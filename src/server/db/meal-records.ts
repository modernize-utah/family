import { findPersonRowInScope } from "@/server/db/current-person";
import { asBoolean, asDateOnly, asIso, asString, asStringOrNull } from "@/server/db/map";
import { createId, withScope, type ScopedClient } from "@/server/db/scoped";
import { isMealRuleKind, isMealSlot, isMealStatus, type MealSlot } from "@/lib/meal-rules";
import type {
  Meal,
  MealItem,
  MealPlan,
  MealRule,
  MealRuleSet,
  MealRuleSetGrant,
} from "@/server/meals/types";
import { personFullName } from "@/lib/slug";

function asIntArray(value: unknown): number[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((entry): entry is number => typeof entry === "number" && Number.isInteger(entry));
}

function mapRule(row: Record<string, unknown>): MealRule {
  const kind = asString(row.kind);
  return {
    id: asString(row.id),
    familyId: asString(row.familyId),
    ruleSetId: asString(row.ruleSetId),
    kind: isMealRuleKind(kind) ? kind : "require",
    label: asString(row.label),
  };
}

function mapRuleSet(row: Record<string, unknown>, rules: MealRule[]): MealRuleSet {
  return {
    id: asString(row.id),
    familyId: asString(row.familyId),
    name: asString(row.name),
    isDefault: asBoolean(row.isDefault),
    daysOfWeek: asIntArray(row.daysOfWeek),
    requiresPermission: asBoolean(row.requiresPermission),
    birthdayOnly: asBoolean(row.birthdayOnly),
    rules,
  };
}

function mapItem(row: Record<string, unknown>): MealItem {
  return {
    id: asString(row.id),
    mealId: asString(row.mealId),
    name: asString(row.name),
    requirementLabel: asString(row.requirementLabel),
  };
}

function mapMeal(
  row: Record<string, unknown>,
  items: MealItem[],
  forbidChecks: string[],
  createdByName: string,
): Meal {
  const status = asString(row.status, "draft");
  return {
    id: asString(row.id),
    familyId: asString(row.familyId),
    name: asString(row.name),
    status: isMealStatus(status) ? status : "draft",
    ruleSetId: asStringOrNull(row.ruleSetId),
    createdByPersonId: asString(row.createdByPersonId),
    createdByName,
    acceptedByPersonId: asStringOrNull(row.acceptedByPersonId),
    acceptedAt: asIso(row.acceptedAt),
    items,
    forbidChecks,
    createdAt: asIso(row.createdAt) ?? "",
    updatedAt: asIso(row.updatedAt) ?? "",
  };
}

function mapPlan(row: Record<string, unknown>, mealName: string): MealPlan {
  const slot = asString(row.slot, "dinner");
  return {
    id: asString(row.id),
    familyId: asString(row.familyId),
    date: asDateOnly(row.date) ?? "",
    slot: isMealSlot(slot) ? slot : "dinner",
    mealId: asString(row.mealId),
    mealName,
    ruleSetId: asStringOrNull(row.ruleSetId),
    plannedByPersonId: asString(row.plannedByPersonId),
  };
}

function mapGrant(row: Record<string, unknown>): MealRuleSetGrant {
  return {
    id: asString(row.id),
    familyId: asString(row.familyId),
    ruleSetId: asString(row.ruleSetId),
    date: asDateOnly(row.date) ?? "",
    grantedByPersonId: asString(row.grantedByPersonId),
  };
}

async function personName(db: ScopedClient, personId: string): Promise<string> {
  const person = await db.person.findFirst({ where: { id: personId } });
  if (!person) {
    return "";
  }
  return (
    personFullName({
      givenName: asString(person.givenName),
      middleName: asString(person.middleName),
      familyName: asString(person.familyName),
      displayName: asString(person.displayName),
    }) || asString(person.displayName)
  );
}

async function loadRuleSets(db: ScopedClient, familyId: string): Promise<MealRuleSet[]> {
  const sets = await db.mealRuleSet.findMany({
    where: { familyId },
    orderBy: { createdAt: "asc" },
  });
  const rules = await db.mealRule.findMany({
    where: { familyId },
    orderBy: { createdAt: "asc" },
  });
  const rulesBySet = new Map<string, MealRule[]>();
  for (const row of rules) {
    const rule = mapRule(row);
    const list = rulesBySet.get(rule.ruleSetId) ?? [];
    list.push(rule);
    rulesBySet.set(rule.ruleSetId, list);
  }
  return sets.map((row) => mapRuleSet(row, rulesBySet.get(asString(row.id)) ?? []));
}

async function loadMeals(db: ScopedClient, familyId: string): Promise<Meal[]> {
  const rows = await db.meal.findMany({
    where: { familyId },
    orderBy: { updatedAt: "desc" },
  });
  const items = await db.mealItem.findMany({
    where: { familyId },
    orderBy: { createdAt: "asc" },
  });
  const checks = await db.mealRequirementCheck.findMany({
    where: { familyId },
    orderBy: { createdAt: "asc" },
  });
  const itemsByMeal = new Map<string, MealItem[]>();
  for (const row of items) {
    const item = mapItem(row);
    const list = itemsByMeal.get(item.mealId) ?? [];
    list.push(item);
    itemsByMeal.set(item.mealId, list);
  }
  const checksByMeal = new Map<string, string[]>();
  for (const row of checks) {
    const mealId = asString(row.mealId);
    const list = checksByMeal.get(mealId) ?? [];
    list.push(asString(row.label));
    checksByMeal.set(mealId, list);
  }
  const names = new Map<string, string>();
  const meals: Meal[] = [];
  for (const row of rows) {
    const createdByPersonId = asString(row.createdByPersonId);
    if (!names.has(createdByPersonId)) {
      names.set(createdByPersonId, await personName(db, createdByPersonId));
    }
    meals.push(
      mapMeal(
        row,
        itemsByMeal.get(asString(row.id)) ?? [],
        checksByMeal.get(asString(row.id)) ?? [],
        names.get(createdByPersonId) ?? "",
      ),
    );
  }
  return meals;
}

export async function currentMealPerson(userId: string) {
  return withScope({ type: "user", userId }, async (db) => {
    const person = await findPersonRowInScope(db, userId);
    return person ? { id: asString(person.id) } : null;
  });
}

export async function listMealRuleSetsForUser(userId: string, familyId: string): Promise<MealRuleSet[]> {
  return withScope({ type: "family", familyId, userId }, (db) => loadRuleSets(db, familyId));
}

export async function getMealRuleSetForUser(
  userId: string,
  familyId: string,
  ruleSetId: string,
): Promise<MealRuleSet | null> {
  const sets = await listMealRuleSetsForUser(userId, familyId);
  return sets.find((set) => set.id === ruleSetId) ?? null;
}

export async function createMealRuleSetForUser(
  userId: string,
  familyId: string,
  input: {
    name: string;
    isDefault: boolean;
    daysOfWeek: number[];
    requiresPermission: boolean;
    birthdayOnly: boolean;
    rules: Array<{ kind: string; label: string }>;
  },
): Promise<MealRuleSet> {
  const id = createId("mrset");
  await withScope({ type: "family", familyId, userId }, async (db) => {
    if (input.isDefault) {
      await db.mealRuleSet.updateMany({ where: { familyId, isDefault: true }, data: { isDefault: false } });
    }
    await db.mealRuleSet.create({
      data: {
        id,
        familyId,
        name: input.name,
        isDefault: input.isDefault,
        daysOfWeek: input.daysOfWeek,
        requiresPermission: input.requiresPermission,
        birthdayOnly: input.birthdayOnly,
        updatedAt: new Date(),
      },
    });
    for (const rule of input.rules) {
      await db.mealRule.create({
        data: {
          id: createId("mrule"),
          familyId,
          ruleSetId: id,
          kind: rule.kind,
          label: rule.label,
          updatedAt: new Date(),
        },
      });
    }
  });
  const created = await getMealRuleSetForUser(userId, familyId, id);
  if (!created) {
    throw new Error("Meal rule set was not created");
  }
  return created;
}

export async function updateMealRuleSetForUser(
  userId: string,
  familyId: string,
  ruleSetId: string,
  input: {
    name: string;
    isDefault: boolean;
    daysOfWeek: number[];
    requiresPermission: boolean;
    birthdayOnly: boolean;
    rules: Array<{ kind: string; label: string }>;
  },
): Promise<MealRuleSet | null> {
  const existing = await getMealRuleSetForUser(userId, familyId, ruleSetId);
  if (!existing) {
    return null;
  }
  await withScope({ type: "family", familyId, userId }, async (db) => {
    if (input.isDefault) {
      await db.mealRuleSet.updateMany({ where: { familyId, isDefault: true }, data: { isDefault: false } });
    }
    await db.mealRuleSet.updateMany({
      where: { id: ruleSetId, familyId },
      data: {
        name: input.name,
        isDefault: input.isDefault,
        daysOfWeek: input.daysOfWeek,
        requiresPermission: input.requiresPermission,
        birthdayOnly: input.birthdayOnly,
      },
    });
    await db.mealRule.deleteMany({ where: { familyId, ruleSetId } });
    for (const rule of input.rules) {
      await db.mealRule.create({
        data: {
          id: createId("mrule"),
          familyId,
          ruleSetId,
          kind: rule.kind,
          label: rule.label,
          updatedAt: new Date(),
        },
      });
    }
  });
  return getMealRuleSetForUser(userId, familyId, ruleSetId);
}

export async function deleteMealRuleSetForUser(userId: string, familyId: string, ruleSetId: string): Promise<boolean> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const result = (await db.mealRuleSet.deleteMany({ where: { id: ruleSetId, familyId } })) as { count?: number };
    return (result.count ?? 0) > 0;
  });
}

export async function listMealsForUser(userId: string, familyId: string): Promise<Meal[]> {
  return withScope({ type: "family", familyId, userId }, (db) => loadMeals(db, familyId));
}

export async function getMealForUser(userId: string, familyId: string, mealId: string): Promise<Meal | null> {
  const meals = await listMealsForUser(userId, familyId);
  return meals.find((meal) => meal.id === mealId) ?? null;
}

async function replaceMealContents(
  db: ScopedClient,
  familyId: string,
  mealId: string,
  items: Array<{ name: string; requirementLabel: string }>,
  forbidChecks: string[],
) {
  await db.mealItem.deleteMany({ where: { familyId, mealId } });
  await db.mealRequirementCheck.deleteMany({ where: { familyId, mealId } });
  for (const item of items) {
    await db.mealItem.create({
      data: {
        id: createId("mitem"),
        familyId,
        mealId,
        name: item.name,
        requirementLabel: item.requirementLabel,
        updatedAt: new Date(),
      },
    });
  }
  for (const label of forbidChecks) {
    await db.mealRequirementCheck.create({
      data: {
        id: createId("mcheck"),
        familyId,
        mealId,
        label,
      },
    });
  }
}

export async function createMealForUser(
  userId: string,
  familyId: string,
  input: {
    name: string;
    status: string;
    ruleSetId: string | null;
    createdByPersonId: string;
    acceptedByPersonId: string | null;
    acceptedAt: Date | null;
    items: Array<{ name: string; requirementLabel: string }>;
    forbidChecks: string[];
  },
): Promise<Meal> {
  const id = createId("meal");
  await withScope({ type: "family", familyId, userId }, async (db) => {
    await db.meal.create({
      data: {
        id,
        familyId,
        name: input.name,
        status: input.status,
        ruleSetId: input.ruleSetId,
        createdByPersonId: input.createdByPersonId,
        acceptedByPersonId: input.acceptedByPersonId,
        acceptedAt: input.acceptedAt,
        updatedAt: new Date(),
      },
    });
    await replaceMealContents(db, familyId, id, input.items, input.forbidChecks);
  });
  const created = await getMealForUser(userId, familyId, id);
  if (!created) {
    throw new Error("Meal was not created");
  }
  return created;
}

export async function updateMealForUser(
  userId: string,
  familyId: string,
  mealId: string,
  input: {
    name: string;
    status: string;
    ruleSetId: string | null;
    acceptedByPersonId: string | null;
    acceptedAt: Date | null;
    items: Array<{ name: string; requirementLabel: string }>;
    forbidChecks: string[];
  },
): Promise<Meal | null> {
  const existing = await getMealForUser(userId, familyId, mealId);
  if (!existing) {
    return null;
  }
  await withScope({ type: "family", familyId, userId }, async (db) => {
    await db.meal.updateMany({
      where: { id: mealId, familyId },
      data: {
        name: input.name,
        status: input.status,
        ruleSetId: input.ruleSetId,
        acceptedByPersonId: input.acceptedByPersonId,
        acceptedAt: input.acceptedAt,
      },
    });
    await replaceMealContents(db, familyId, mealId, input.items, input.forbidChecks);
  });
  return getMealForUser(userId, familyId, mealId);
}

export async function deleteMealForUser(userId: string, familyId: string, mealId: string): Promise<boolean> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const result = (await db.meal.deleteMany({ where: { id: mealId, familyId } })) as { count?: number };
    return (result.count ?? 0) > 0;
  });
}

export async function listMealPlansForUser(
  userId: string,
  familyId: string,
  from: string,
  to: string,
): Promise<MealPlan[]> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const rows = await db.mealPlan.findMany({
      where: {
        familyId,
        date: { gte: new Date(`${from}T00:00:00.000Z`), lte: new Date(`${to}T00:00:00.000Z`) },
      },
      orderBy: { date: "asc" },
    });
    const meals = await db.meal.findMany({ where: { familyId } });
    const names = new Map(meals.map((meal) => [asString(meal.id), asString(meal.name)]));
    return rows.map((row) => mapPlan(row, names.get(asString(row.mealId)) ?? ""));
  });
}

export async function upsertMealPlanForUser(
  userId: string,
  familyId: string,
  input: {
    date: string;
    slot: MealSlot;
    mealId: string;
    ruleSetId: string | null;
    plannedByPersonId: string;
  },
): Promise<MealPlan> {
  const date = new Date(`${input.date}T00:00:00.000Z`);
  await withScope({ type: "family", familyId, userId }, async (db) => {
    const existing = await db.mealPlan.findFirst({
      where: { familyId, date, slot: input.slot },
    });
    if (existing) {
      await db.mealPlan.updateMany({
        where: { id: asString(existing.id), familyId },
        data: {
          mealId: input.mealId,
          ruleSetId: input.ruleSetId,
          plannedByPersonId: input.plannedByPersonId,
        },
      });
      return;
    }
    await db.mealPlan.create({
      data: {
        id: createId("mplan"),
        familyId,
        date,
        slot: input.slot,
        mealId: input.mealId,
        ruleSetId: input.ruleSetId,
        plannedByPersonId: input.plannedByPersonId,
        updatedAt: new Date(),
      },
    });
  });
  const plans = await listMealPlansForUser(userId, familyId, input.date, input.date);
  const plan = plans.find((entry) => entry.slot === input.slot);
  if (!plan) {
    throw new Error("Meal plan was not saved");
  }
  return plan;
}

export async function deleteMealPlanForUser(
  userId: string,
  familyId: string,
  dateKey: string,
  slot: MealSlot,
): Promise<boolean> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const result = (await db.mealPlan.deleteMany({
      where: { familyId, date: new Date(`${dateKey}T00:00:00.000Z`), slot },
    })) as { count?: number };
    return (result.count ?? 0) > 0;
  });
}

export async function listMealRuleSetGrantsForUser(
  userId: string,
  familyId: string,
  from: string,
  to: string,
): Promise<MealRuleSetGrant[]> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const rows = await db.mealRuleSetGrant.findMany({
      where: {
        familyId,
        date: { gte: new Date(`${from}T00:00:00.000Z`), lte: new Date(`${to}T00:00:00.000Z`) },
      },
    });
    return rows.map(mapGrant);
  });
}

export async function grantMealRuleSetForUser(
  userId: string,
  familyId: string,
  input: { ruleSetId: string; date: string; grantedByPersonId: string },
): Promise<MealRuleSetGrant> {
  const date = new Date(`${input.date}T00:00:00.000Z`);
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const existing = await db.mealRuleSetGrant.findFirst({
      where: { familyId, ruleSetId: input.ruleSetId, date },
    });
    if (existing) {
      return mapGrant(existing);
    }
    const row = await db.mealRuleSetGrant.create({
      data: {
        id: createId("mgrant"),
        familyId,
        ruleSetId: input.ruleSetId,
        date,
        grantedByPersonId: input.grantedByPersonId,
      },
    });
    return mapGrant(row);
  });
}

export async function revokeMealRuleSetGrantForUser(
  userId: string,
  familyId: string,
  ruleSetId: string,
  dateKey: string,
): Promise<boolean> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const result = (await db.mealRuleSetGrant.deleteMany({
      where: { familyId, ruleSetId, date: new Date(`${dateKey}T00:00:00.000Z`) },
    })) as { count?: number };
    return (result.count ?? 0) > 0;
  });
}
