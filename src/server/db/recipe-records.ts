import type { Fraction } from "@/lib/recipe-amounts";
import type { RecipeDraft, RecipeIngredient, RecipeRecord, RecipeVisibility } from "@/lib/recipes";
import { asIso, asString, asStringOrNull } from "@/server/db/map";
import { createId, withScope, type ScopedClient } from "@/server/db/scoped";

type Row = Record<string, unknown>;

/** The viewer's family and the families connected to it. */
export type RecipeAudience = { familyId: string; connectedFamilyIds: string[] };

export type RecipeSource = { sourceUrl: string | null; sourceImageUrls: string[]; imageUrl?: string };

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];
}

function readFraction(numerator: unknown, denominator: unknown): Fraction | null {
  return typeof numerator === "number" && typeof denominator === "number" ? { numerator, denominator } : null;
}

function mapIngredient(row: Row): RecipeIngredient {
  return {
    id: asString(row.id),
    name: asString(row.name),
    amount: readFraction(row.numerator, row.denominator),
    maxAmount: readFraction(row.maxNumerator, row.maxDenominator),
    unit: asString(row.unit),
    note: asString(row.note),
  };
}

function visibleWhere(audience: RecipeAudience, where: Row = {}): Row {
  return {
    AND: [
      where,
      {
        OR: [
          { familyId: audience.familyId },
          { familyId: { in: audience.connectedFamilyIds }, visibility: "extended" },
        ],
      },
    ],
  };
}

async function hydrate(db: ScopedClient, rows: Row[]): Promise<RecipeRecord[]> {
  if (rows.length === 0) {
    return [];
  }
  const ingredients = await db.recipeIngredient.findMany({
    where: { recipeId: { in: rows.map((row) => asString(row.id)) } },
    orderBy: { position: "asc" },
  });
  const names = new Map<string, string>();
  // The family scope accepts only an exact family ID.
  for (const id of new Set(rows.map((row) => asString(row.familyId)))) {
    const family = await db.family.findFirst({ where: { id }, select: { name: true } });
    names.set(id, asString(family?.name));
  }
  const byRecipe = new Map<string, RecipeIngredient[]>();
  for (const row of ingredients) {
    const key = asString(row.recipeId);
    byRecipe.set(key, [...(byRecipe.get(key) ?? []), mapIngredient(row)]);
  }
  return rows.map((row) => ({
    id: asString(row.id),
    familyId: asString(row.familyId),
    familyName: names.get(asString(row.familyId)) ?? "",
    createdByPersonId: asStringOrNull(row.createdByPersonId),
    title: asString(row.title),
    baseServings: Number(row.baseServings),
    ingredients: byRecipe.get(asString(row.id)) ?? [],
    instructions: strings(row.instructions),
    visibility: row.visibility === "extended" ? "extended" : "immediate",
    sourceUrl: asStringOrNull(row.sourceUrl),
    sourceImageUrls: strings(row.sourceImageUrls),
    imageUrl: asStringOrNull(row.imageUrl),
    createdAt: asIso(row.createdAt) ?? "",
    updatedAt: asIso(row.updatedAt) ?? "",
  }));
}

async function loadOne(db: ScopedClient, where: Row): Promise<RecipeRecord | null> {
  const row = await db.recipe.findFirst({ where });
  return row ? ((await hydrate(db, [row]))[0] ?? null) : null;
}

async function lockOwned(db: ScopedClient, familyId: string, id: string) {
  await db.$queryRaw`SELECT "id" FROM "recipes" WHERE "id" = ${id} AND "family_id" = ${familyId} FOR UPDATE`;
  return loadOne(db, { id, familyId });
}

function fieldsOf(draft: RecipeDraft) {
  return {
    title: draft.title,
    baseServings: draft.baseServings,
    instructions: draft.instructions,
    visibility: draft.visibility,
  };
}

async function writeIngredients(db: ScopedClient, recipeId: string, familyId: string, draft: RecipeDraft) {
  await db.recipeIngredient.deleteMany({ where: { recipeId, familyId } });
  for (const [position, item] of draft.ingredients.entries()) {
    await db.recipeIngredient.create({
      data: {
        id: createId("ring"),
        recipeId,
        familyId,
        position,
        name: item.name,
        numerator: item.amount?.numerator ?? null,
        denominator: item.amount?.denominator ?? null,
        maxNumerator: item.maxAmount?.numerator ?? null,
        maxDenominator: item.maxAmount?.denominator ?? null,
        unit: item.unit,
        note: item.note,
      },
    });
  }
}

export async function listRecipes(userId: string, audience: RecipeAudience): Promise<RecipeRecord[]> {
  return withScope({ type: "user", userId }, async (db) =>
    hydrate(db, await db.recipe.findMany({ where: visibleWhere(audience), orderBy: { title: "asc" } })),
  );
}

export async function findRecipe(userId: string, audience: RecipeAudience, id: string) {
  return withScope({ type: "user", userId }, (db) => loadOne(db, visibleWhere(audience, { id })));
}

/** Titles of the given recipes that the viewer may still see. */
export async function visibleRecipeTitles(userId: string, audience: RecipeAudience, ids: string[]) {
  if (ids.length === 0) {
    return new Map<string, string>();
  }
  return withScope({ type: "user", userId }, async (db) => {
    const rows = await db.recipe.findMany({
      where: visibleWhere(audience, { id: { in: ids } }),
      select: { id: true, title: true },
    });
    return new Map(rows.map((row) => [asString(row.id), asString(row.title)]));
  });
}

export async function createRecipe(
  userId: string,
  owner: { familyId: string; personId: string },
  draft: RecipeDraft,
  source: RecipeSource,
): Promise<RecipeRecord> {
  return withScope({ type: "family", familyId: owner.familyId, userId }, async (db) => {
    const id = createId("recipe");
    await db.recipe.create({
      data: { id, familyId: owner.familyId, createdByPersonId: owner.personId, ...fieldsOf(draft), ...source },
    });
    await writeIngredients(db, id, owner.familyId, draft);
    return (await loadOne(db, { id })) as RecipeRecord;
  });
}

export async function updateRecipe(userId: string, familyId: string, id: string, draft: RecipeDraft) {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    if (!(await lockOwned(db, familyId, id))) {
      return null;
    }
    await db.recipe.updateMany({ where: { id, familyId }, data: { ...fieldsOf(draft), updatedAt: new Date() } });
    await writeIngredients(db, id, familyId, draft);
    return loadOne(db, { id });
  });
}

export async function setRecipeVisibility(userId: string, familyId: string, id: string, visibility: RecipeVisibility) {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    await db.recipe.updateMany({ where: { id, familyId }, data: { visibility } });
    return loadOne(db, { id, familyId });
  });
}

export async function setRecipeImage(userId: string, familyId: string, id: string, imageUrl: string | null) {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const current = await lockOwned(db, familyId, id);
    if (!current) {
      return null;
    }
    await db.recipe.updateMany({ where: { id, familyId }, data: { imageUrl } });
    return { recipe: (await loadOne(db, { id })) as RecipeRecord, previous: current.imageUrl };
  });
}

export async function deleteRecipe(userId: string, familyId: string, id: string): Promise<string[] | null> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const current = await lockOwned(db, familyId, id);
    if (!current) {
      return null;
    }
    await db.recipe.deleteMany({ where: { id, familyId } });
    return [...current.sourceImageUrls, ...(current.imageUrl ? [current.imageUrl] : [])];
  });
}

/** Counts one import against the family's rolling 24-hour limit. Returns false when the limit is reached. */
export async function claimRecipeImport(userId: string, familyId: string, limit: number): Promise<boolean> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`recipe-import:${familyId}`}))`;
    const recent = await db.recipeImportEvent.findMany({
      where: { familyId, createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
      select: { id: true },
      take: limit,
    });
    if (recent.length >= limit) {
      return false;
    }
    await db.recipeImportEvent.create({ data: { id: createId("rimp"), familyId } });
    return true;
  });
}
