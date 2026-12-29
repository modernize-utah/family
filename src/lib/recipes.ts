import { formatExactAmount, parseAmount, type MeasuredIngredient } from "@/lib/recipe-amounts";

export const RECIPE_VISIBILITIES = ["immediate", "extended"] as const;
export type RecipeVisibility = (typeof RECIPE_VISIBILITIES)[number];

export const RECIPE_TITLE_MAX = 120;
export const RECIPE_SERVINGS_MAX = 500;
export const RECIPE_INGREDIENTS_MAX = 100;
export const RECIPE_INGREDIENT_NAME_MAX = 160;
export const RECIPE_UNIT_MAX = 40;
export const RECIPE_NOTE_MAX = 200;
export const RECIPE_STEPS_MAX = 60;
export const RECIPE_STEP_MAX = 3000;
export const RECIPE_SOURCE_IMAGES_MAX = 4;
export const RECIPE_URL_MAX = 2000;

export type RecipeIngredient = MeasuredIngredient & { id: string };

export type RecipeRecord = {
  id: string;
  familyId: string;
  familyName: string;
  createdByPersonId: string | null;
  title: string;
  baseServings: number;
  ingredients: RecipeIngredient[];
  instructions: string[];
  visibility: RecipeVisibility;
  sourceUrl: string | null;
  sourceImageUrls: string[];
  imageUrl: string | null;
  createdAt: string;
  updatedAt: string;
};

export type Recipe = RecipeRecord & { canEdit: boolean; shared: boolean };

export type RecipeIngredientInput = { name: string; amount?: string | number | null; unit?: string | null; note?: string | null };

export type RecipeInput = {
  title: string;
  baseServings: number;
  ingredients: RecipeIngredientInput[];
  instructions?: string[];
  visibility?: RecipeVisibility;
  sourceToken?: string | null;
  /** Leaves out the photo that came with an imported page. */
  skipImportedImage?: boolean;
};

export type RecipeDraft = {
  title: string;
  baseServings: number;
  ingredients: MeasuredIngredient[];
  instructions: string[];
  visibility: RecipeVisibility;
};

/** What the model read from a photo or page. Nothing here is saved yet. */
export type RecipePreview = {
  draft: {
    title: string;
    baseServings: number | null;
    ingredients: Array<{ name: string; amount: string; unit: string; note: string }>;
    instructions: string[];
  };
  missing: string[];
  warnings: string[];
  sourceToken: string;
  sourceUrl: string | null;
  sourceImageUrls: string[];
  /** The main photo of an imported page, saved as the dish photo unless skipped. */
  imageUrl: string | null;
};

export class RecipeInputError extends Error {}

export function isRecipeVisibility(value: unknown): value is RecipeVisibility {
  return (RECIPE_VISIBILITIES as readonly unknown[]).includes(value);
}

export function isServings(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= RECIPE_SERVINGS_MAX;
}

function text(value: unknown, label: string, max: number, required = false): string {
  if (value === undefined || value === null) {
    value = "";
  }
  if (typeof value !== "string") {
    throw new RecipeInputError(`${label} must be text`);
  }
  const trimmed = value.trim();
  if (required && !trimmed) {
    throw new RecipeInputError(`${label} is required`);
  }
  if (trimmed.length > max) {
    throw new RecipeInputError(`${label} must be ${max} characters or fewer`);
  }
  return trimmed;
}

function normalizeIngredient(input: RecipeIngredientInput, index: number): MeasuredIngredient {
  const label = `Ingredient ${index + 1}`;
  if (!input || typeof input !== "object") {
    throw new RecipeInputError(`${label} is invalid`);
  }
  const name = text(input.name, `${label} name`, RECIPE_INGREDIENT_NAME_MAX, true);
  const raw = typeof input.amount === "number" ? String(input.amount) : text(input.amount, `${label} amount`, 40);
  const parsed = raw ? parseAmount(raw) : null;
  if (raw && !parsed) {
    throw new RecipeInputError(`Use an amount like 1 1/2, 0.5, or 2-3 for ${name}`);
  }
  return {
    name,
    amount: parsed?.amount ?? null,
    maxAmount: parsed?.maxAmount ?? null,
    unit: text(input.unit, `${label} unit`, RECIPE_UNIT_MAX),
    note: text(input.note, `${label} note`, RECIPE_NOTE_MAX),
  };
}

export function normalizeRecipe(input: RecipeInput): RecipeDraft {
  const title = text(input.title, "Recipe title", RECIPE_TITLE_MAX, true);
  if (!isServings(input.baseServings)) {
    throw new RecipeInputError(`Servings must be a whole number from 1 to ${RECIPE_SERVINGS_MAX}`);
  }
  if (!Array.isArray(input.ingredients) || input.ingredients.length === 0) {
    throw new RecipeInputError("Add at least one ingredient");
  }
  if (input.ingredients.length > RECIPE_INGREDIENTS_MAX) {
    throw new RecipeInputError(`A recipe can have up to ${RECIPE_INGREDIENTS_MAX} ingredients`);
  }
  const steps = input.instructions ?? [];
  if (!Array.isArray(steps) || steps.length > RECIPE_STEPS_MAX) {
    throw new RecipeInputError(`A recipe can have up to ${RECIPE_STEPS_MAX} steps`);
  }
  const visibility = input.visibility ?? "immediate";
  if (!isRecipeVisibility(visibility)) {
    throw new RecipeInputError("Choose immediate or extended family");
  }
  return {
    title,
    baseServings: input.baseServings,
    ingredients: input.ingredients.map(normalizeIngredient),
    instructions: steps.map((step, index) => text(step, `Step ${index + 1}`, RECIPE_STEP_MAX)).filter(Boolean),
    visibility,
  };
}

export function ingredientToInput(ingredient: MeasuredIngredient) {
  return {
    name: ingredient.name,
    amount: formatExactAmount(ingredient.amount, ingredient.maxAmount),
    unit: ingredient.unit,
    note: ingredient.note,
  };
}

export function recipeMatches(recipe: Pick<RecipeRecord, "title" | "ingredients" | "familyName">, query: string) {
  const needle = query.trim().toLowerCase();
  if (!needle) {
    return true;
  }
  return [recipe.title, recipe.familyName, ...recipe.ingredients.map((item) => item.name)].some((value) =>
    value.toLowerCase().includes(needle),
  );
}

export function recipePath(id: string) {
  return `/recipes/${encodeURIComponent(id)}`;
}
