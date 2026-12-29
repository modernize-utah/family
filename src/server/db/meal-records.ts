import { findPersonRowInScope } from "@/server/db/current-person";
import { asBoolean, asDateOnly, asIso, asString, asStringOrNull } from "@/server/db/map";
import { createId, withScope, type ScopedClient } from "@/server/db/scoped";
import { isMealPrepKind, isMealRequestStatus, isMealSlot, isMealStatus, type MealPrepKind, type MealSlot } from "@/lib/meal-rules";
import type {
  Meal,
  MealItem,
  MealPlan,
  MealPrepItem,
  MealSuggestionRequest,
  MealRuleSet,
  MealRuleSetGrant,
} from "@/server/meals/types";
import { householdName } from "@/lib/person-name";

function asIntArray(value: unknown): number[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((entry): entry is number => typeof entry === "number" && Number.isInteger(entry));
}

function mapRuleSet(row: Record<string, unknown>): MealRuleSet {
  return {
    id: asString(row.id),
    familyId: asString(row.familyId),
    name: asString(row.name),
    isDefault: asBoolean(row.isDefault),
    daysOfWeek: asIntArray(row.daysOfWeek),
    requiresPermission: asBoolean(row.requiresPermission),
    birthdayOnly: asBoolean(row.birthdayOnly),
    instructions: asString(row.instructions),
  };
}

function mapItem(row: Record<string, unknown>): MealItem {
  return {
    id: asString(row.id),
    mealId: asString(row.mealId),
    name: asString(row.name),
    ...(typeof row.recipeId === "string" ? { recipeId: row.recipeId } : {}),
  };
}

function mapMeal(
  row: Record<string, unknown>,
  items: MealItem[],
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
  return householdName(
    {
      familyTitle: asString(person.familyTitle),
      preferredName: asString(person.preferredName),
      givenName: asString(person.givenName),
      middleName: asString(person.middleName),
      familyName: asString(person.familyName),
      displayName: asString(person.displayName),
    },
    "",
  );
}

async function loadRuleSets(db: ScopedClient, familyId: string): Promise<MealRuleSet[]> {
  const sets = await db.mealRuleSet.findMany({
    where: { familyId },
    orderBy: { createdAt: "asc" },
  });
  return sets.map(mapRuleSet);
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
  const itemsByMeal = new Map<string, MealItem[]>();
  for (const row of items) {
    const item = mapItem(row);
    const list = itemsByMeal.get(item.mealId) ?? [];
    list.push(item);
    itemsByMeal.set(item.mealId, list);
  }
  const names = new Map<string, string>();
  const meals: Meal[] = [];
  for (const row of rows) {
    const createdByPersonId = asString(row.createdByPersonId);
    if (!names.has(createdByPersonId)) {
      names.set(createdByPersonId, await personName(db, createdByPersonId));
    }
    meals.push(
      mapMeal(row, itemsByMeal.get(asString(row.id)) ?? [], names.get(createdByPersonId) ?? ""),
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
    instructions: string;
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
        instructions: input.instructions,
        updatedAt: new Date(),
      },
    });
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
    instructions: string;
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
        instructions: input.instructions,
      },
    });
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
  items: Array<{ name: string; recipeId?: string | null }>,
) {
  await db.mealItem.deleteMany({ where: { familyId, mealId } });
  for (const item of items) {
    await db.mealItem.create({
      data: {
        id: createId("mitem"),
        familyId,
        mealId,
        name: item.name,
        recipeId: item.recipeId ?? null,
        updatedAt: new Date(),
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
    items: Array<{ name: string; recipeId?: string | null }>;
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
    await replaceMealContents(db, familyId, id, input.items);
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
    items: Array<{ name: string; recipeId?: string | null }>;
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
    await replaceMealContents(db, familyId, mealId, input.items);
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

function dateOnly(dateKey: string): Date {
  return new Date(`${dateKey}T00:00:00.000Z`);
}

type MealPrepItemData = {
  kind: MealPrepKind;
  title: string;
  dueDate: string;
  time: string | null;
  timeZone: string;
  calendarEventId: string | null;
};

function mapPrepItem(row: Record<string, unknown>): MealPrepItem {
  const kind = asString(row.kind, "prep");
  const date = asDateOnly(row.date) ?? "";
  return {
    id: asString(row.id),
    familyId: asString(row.familyId),
    date,
    kind: isMealPrepKind(kind) ? kind : "prep",
    title: asString(row.title),
    dueDate: asDateOnly(row.dueDate) ?? date,
    time: asStringOrNull(row.time),
    timeZone: asString(row.timeZone, "UTC"),
    calendarEventId: asStringOrNull(row.calendarEventId),
    createdByPersonId: asStringOrNull(row.createdByPersonId),
  };
}

export async function listMealPrepItemsForUser(
  userId: string,
  familyId: string,
  from: string,
  to: string,
): Promise<MealPrepItem[]> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const rows = await db.mealPrepItem.findMany({
      where: { familyId, date: { gte: dateOnly(from), lte: dateOnly(to) } },
      orderBy: [{ dueDate: "asc" }, { time: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
    });
    return rows.map(mapPrepItem);
  });
}

export async function getMealPrepItemForUser(
  userId: string,
  familyId: string,
  itemId: string,
): Promise<MealPrepItem | null> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const row = await db.mealPrepItem.findFirst({ where: { id: itemId, familyId } });
    return row ? mapPrepItem(row) : null;
  });
}

export async function createMealPrepItemForUser(
  userId: string,
  familyId: string,
  input: MealPrepItemData & { date: string; createdByPersonId: string },
): Promise<MealPrepItem> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const row = await db.mealPrepItem.create({
      data: {
        ...input,
        id: createId("mprep"),
        familyId,
        date: dateOnly(input.date),
        dueDate: dateOnly(input.dueDate),
        updatedAt: new Date(),
      },
    });
    return mapPrepItem(row);
  });
}

export async function updateMealPrepItemForUser(
  userId: string,
  familyId: string,
  itemId: string,
  input: MealPrepItemData,
): Promise<MealPrepItem | null> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    await db.mealPrepItem.updateMany({
      where: { id: itemId, familyId },
      data: { ...input, dueDate: dateOnly(input.dueDate) },
    });
    const row = await db.mealPrepItem.findFirst({ where: { id: itemId, familyId } });
    return row ? mapPrepItem(row) : null;
  });
}

export async function deleteMealPrepItemForUser(userId: string, familyId: string, itemId: string): Promise<void> {
  await withScope({ type: "family", familyId, userId }, async (db) => {
    await db.mealPrepItem.deleteMany({ where: { id: itemId, familyId } });
  });
}

async function mapRequests(db: ScopedClient, rows: Record<string, unknown>[]): Promise<MealSuggestionRequest[]> {
  const names = new Map<string, string>();
  async function nameOf(personId: string) {
    if (!names.has(personId)) {
      names.set(personId, await personName(db, personId));
    }
    return names.get(personId) ?? "";
  }
  const requests: MealSuggestionRequest[] = [];
  for (const row of rows) {
    const status = asString(row.status, "open");
    const requestedByPersonId = asString(row.requestedByPersonId);
    const requestedOfPersonId = asString(row.requestedOfPersonId);
    requests.push({
      id: asString(row.id),
      familyId: asString(row.familyId),
      requestedByPersonId,
      requestedByName: await nameOf(requestedByPersonId),
      requestedOfPersonId,
      requestedOfName: await nameOf(requestedOfPersonId),
      date: asDateOnly(row.date),
      note: asString(row.note),
      status: isMealRequestStatus(status) ? status : "open",
      mealId: asStringOrNull(row.mealId),
      createdAt: asIso(row.createdAt) ?? "",
    });
  }
  return requests;
}

/** Open requests, plus fulfilled requests whose meal is still awaiting acceptance. */
export async function listActiveMealRequestsForUser(
  userId: string,
  familyId: string,
): Promise<MealSuggestionRequest[]> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const rows = await db.mealSuggestionRequest.findMany({
      where: {
        familyId,
        OR: [{ status: "open" }, { status: "fulfilled", meal: { status: { not: "accepted" } } }],
      },
      orderBy: { createdAt: "asc" },
    });
    return mapRequests(db, rows);
  });
}

export async function listOpenMealRequestsForPerson(
  userId: string,
  familyId: string,
  personId: string,
): Promise<MealSuggestionRequest[]> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const rows = await db.mealSuggestionRequest.findMany({
      where: { familyId, status: "open", requestedOfPersonId: personId },
      orderBy: { createdAt: "asc" },
    });
    return mapRequests(db, rows);
  });
}

export async function findMealRequestForUser(
  userId: string,
  familyId: string,
  where: { id: string } | { mealId: string },
): Promise<MealSuggestionRequest | null> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const row = await db.mealSuggestionRequest.findFirst({ where: { ...where, familyId } });
    return row ? ((await mapRequests(db, [row]))[0] ?? null) : null;
  });
}

export async function createMealRequestForUser(
  userId: string,
  familyId: string,
  input: { requestedByPersonId: string; requestedOfPersonId: string; date: string | null; note: string },
): Promise<MealSuggestionRequest> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const row = await db.mealSuggestionRequest.create({
      data: {
        ...input,
        id: createId("mreq"),
        familyId,
        date: input.date ? dateOnly(input.date) : null,
        status: "open",
        updatedAt: new Date(),
      },
    });
    const [request] = await mapRequests(db, [row]);
    if (!request) {
      throw new Error("Meal suggestion request was not created");
    }
    return request;
  });
}

/** Links a draft to an open request, or closes the request. Returns false when it was already closed. */
export async function updateOpenMealRequestForUser(
  userId: string,
  familyId: string,
  requestId: string,
  data: { status: string; mealId?: string },
): Promise<boolean> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const result = (await db.mealSuggestionRequest.updateMany({
      where: { id: requestId, familyId, status: "open" },
      data,
    })) as { count?: number };
    return (result.count ?? 0) > 0;
  });
}
