import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { formatIngredient, formatMeasure } from "@/lib/recipe-amounts";
import {
  RECIPE_INGREDIENTS_MAX,
  RECIPE_SERVINGS_MAX,
  RECIPE_SOURCE_IMAGES_MAX,
  RECIPE_STEPS_MAX,
  RECIPE_VISIBILITIES,
  ingredientToInput,
  recipePath,
  type Recipe,
} from "@/lib/recipes";
import { apiError } from "@/server/api/errors";
import type { Actor } from "@/server/auth/actor";
import { appOrigin } from "@/server/auth/origin";
import type { RecipeImportSource, RecipesService } from "@/server/recipes/recipes-service";
import { ValidationError } from "@/server/tenancy/errors";
import type { ToolContext, ToolDefinition, ToolRisk } from "@/server/tools/types";

const servings = z.number().int().min(1).max(RECIPE_SERVINGS_MAX);
const recipeId = z.string().min(1).max(200).describe("ID of the recipe, from recipes_list.");
const link = (id: string) => new URL(recipePath(id), appOrigin()).toString();

function present(recipe: Recipe, child: boolean, target = recipe.baseServings) {
  return {
    id: recipe.id,
    title: recipe.title,
    baseServings: recipe.baseServings,
    servings: target,
    ingredients: recipe.ingredients.map((item) => ({
      ...ingredientToInput(item),
      ...formatMeasure(item, recipe.baseServings, target),
      display: formatIngredient(item, recipe.baseServings, target),
    })),
    instructions: recipe.instructions,
    visibility: recipe.visibility,
    shared: recipe.shared,
    familyName: recipe.familyName,
    canEdit: recipe.canEdit,
    sourceUrl: recipe.sourceUrl,
    ...(child ? {} : { sourceImageUrls: recipe.sourceImageUrls, imageUrl: recipe.imageUrl }),
    link: link(recipe.id),
  };
}

const REVIEW =
  "Nothing has been saved. Show the user the title, servings, every ingredient with its amount and unit, and the instructions. Ask for any missing fields and whether they want changes. Only after the user approves, call recipes_create with the reviewed fields, this sourceToken, and confirmed: true.";

export function recipesTools(actor: Actor, recipes: RecipesService, child = false): ToolDefinition[] {
  const tools: ToolDefinition[] = [];
  function tool<S extends z.ZodRawShape>(
    name: string,
    config: { title: string; description: string; risk: ToolRisk; routes: string[] },
    shape: S,
    run: (input: z.infer<z.ZodObject<S>>) => Promise<Record<string, unknown>>,
  ) {
    tools.push({
      name,
      group: "meals",
      ...config,
      input: z.object(shape),
      run: (input) => run(input as z.infer<z.ZodObject<S>>),
    });
  }

  tool(
    "recipes_list",
    {
      title: "List recipes",
      description: "List the family's recipes and recipes extended family has shared.",
      risk: "read",
      routes: ["GET /recipes"],
    },
    {
      scope: z.enum(["all", "family", "shared"]).optional().describe("Defaults to all."),
      query: z.string().max(100).optional().describe("Text to find in titles or ingredients."),
    },
    async (input) => ({
      recipes: (await recipes.list(actor, input)).recipes.map((recipe) => ({
        id: recipe.id,
        title: recipe.title,
        baseServings: recipe.baseServings,
        visibility: recipe.visibility,
        shared: recipe.shared,
        familyName: recipe.familyName,
        link: link(recipe.id),
      })),
    }),
  );

  tool(
    "recipes_get",
    {
      title: "Get a recipe",
      description: "Return one recipe. Pass servings to scale the ingredient amounts.",
      risk: "read",
      routes: ["GET /recipes/:id"],
    },
    { recipeId, servings: servings.optional().describe("Servings to scale to. Defaults to the recipe's base servings.") },
    async (input) => ({ recipe: present(await recipes.get(actor, input.recipeId), child, input.servings) }),
  );

  tool(
    "recipes_photo_upload_link",
    {
      title: "Get a recipe photo upload link",
      description:
        "Create a link, valid for 30 minutes, where the user can take or choose photos of a recipe. Use this when you cannot pass the photo itself. Give the user the link, wait until they say they are done, then call recipes_import_preview with the uploadId.",
      risk: "read",
      routes: [],
    },
    {},
    async () => recipes.createUploadLink(actor),
  );

  tool(
    "recipes_import_preview",
    {
      title: "Preview a recipe import",
      description:
        "Read a recipe from a public web page or photos without saving it. Provide exactly one of url, uploadId, imageUrls, or imagesBase64. Show the result to the user and let them make changes before calling recipes_create. When a page has a main photo, imageUrl holds it and recipes_create saves it as the recipe's photo.",
      risk: "read",
      routes: ["POST /recipes/import/preview"],
    },
    {
      url: z.string().max(2000).optional().describe("Public web page with the recipe. No login."),
      uploadId: z.string().max(100).optional().describe("uploadId from recipes_photo_upload_link."),
      imageUrls: z
        .array(z.string().max(2000))
        .min(1)
        .max(RECIPE_SOURCE_IMAGES_MAX)
        .optional()
        .describe("Public https URLs of photos of one recipe, in page order."),
      imagesBase64: z
        .array(z.string())
        .min(1)
        .max(RECIPE_SOURCE_IMAGES_MAX)
        .optional()
        .describe("Base64 JPEG, PNG, or WebP photos of one recipe, up to 2 MB each."),
    },
    async (input) => {
      const sources: RecipeImportSource[] = [];
      if (input.url) sources.push({ url: input.url });
      if (input.uploadId) sources.push({ uploadId: input.uploadId });
      if (input.imageUrls) sources.push({ images: input.imageUrls.map((url) => ({ url })) });
      if (input.imagesBase64) sources.push({ images: input.imagesBase64.map((base64) => ({ base64 })) });
      if (sources.length !== 1) {
        throw new ValidationError("Provide exactly one of url, uploadId, imageUrls, or imagesBase64");
      }
      return { saved: false, ...(await recipes.preview(actor, sources[0])), nextStep: REVIEW };
    },
  );

  tool(
    "recipes_create",
    {
      title: "Save a reviewed recipe",
      description:
        "Save a recipe to the family's collection. Call this only after showing the user the full recipe and getting their approval.",
      risk: "confirm",
      routes: ["POST /recipes"],
    },
    {
      confirmed: z.literal(true).describe("Must be true. Confirms the user reviewed and approved this recipe."),
      title: z.string().min(1),
      baseServings: servings.describe("How many servings the listed amounts make."),
      ingredients: z
        .array(
          z.object({
            name: z.string().min(1),
            amount: z.string().optional().describe('Such as "1 1/2", "2", or "2-3". Empty when there is no amount.'),
            unit: z.string().optional().describe('Such as "cups" or "tbsp".'),
            note: z.string().optional().describe('Such as "diced" or "to taste".'),
          }),
        )
        .min(1)
        .max(RECIPE_INGREDIENTS_MAX),
      instructions: z.array(z.string()).max(RECIPE_STEPS_MAX).optional().describe("Steps in order."),
      visibility: z
        .enum(RECIPE_VISIBILITIES)
        .optional()
        .describe("immediate (default) or extended to share with extended family."),
      sourceToken: z
        .string()
        .optional()
        .describe("sourceToken from recipes_import_preview. Include it to keep the original link or photos and the page's main photo."),
      skipImportedImage: z
        .boolean()
        .optional()
        .describe("True to leave out the photo found on the imported page. Defaults to false."),
    },
    async ({ confirmed, ...input }) => {
      if (confirmed !== true) {
        throw new ValidationError("The user must review and confirm the recipe first");
      }
      return { recipe: present(await recipes.create(actor, input), child) };
    },
  );

  return tools;
}

export function registerRecipesTools(server: McpServer, actor: Actor, recipes: RecipesService) {
  for (const tool of recipesTools(actor, recipes)) {
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: tool.input,
        annotations: {
          readOnlyHint: tool.risk === "read",
          destructiveHint: false,
          openWorldHint: tool.name === "recipes_import_preview",
        },
      },
      async (args: unknown) => {
        try {
          const payload = await tool.run(args as Record<string, unknown>, { actor, child: false } as ToolContext);
          return { content: [{ type: "text" as const, text: JSON.stringify(payload) }], structuredContent: payload };
        } catch (error) {
          const mapped = apiError(error);
          if (!mapped) console.error("Recipes MCP tool failed", error);
          return { isError: true, content: [{ type: "text" as const, text: mapped?.body.error ?? "Something went wrong" }] };
        }
      },
    );
  }
}
