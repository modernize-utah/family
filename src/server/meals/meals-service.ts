import type { Actor } from "@/server/auth/actor";
import { pushMealRequest } from "@/server/push/events";
import { zonedLocalToUtc } from "@/lib/assignment-schedule";
import type { CalendarService } from "@/server/calendar/calendar-service";
import type { CalendarEventInput } from "@/server/calendar/types";
import type { createFieldsService } from "@/server/privacy/fields-service";
import { findFamilyForUser, getDefaultFamilyForUser, getFamilyForUser, getMembershipForUser, listFamilyMembers } from "@/server/db/family-records";
import {
  createMealForUser,
  createMealPrepItemForUser,
  createMealRequestForUser,
  deleteMealPrepItemForUser,
  findMealRequestForUser,
  getMealPrepItemForUser,
  listActiveMealRequestsForUser,
  listMealPrepItemsForUser,
  listOpenMealRequestsForPerson,
  updateMealPrepItemForUser,
  updateOpenMealRequestForUser,
  createMealRuleSetForUser,
  currentMealPerson,
  deleteMealForUser,
  deleteMealPlanForUser,
  deleteMealRuleSetForUser,
  getMealForUser,
  getMealRuleSetForUser,
  grantMealRuleSetForUser,
  listMealPlansForUser,
  listMealRuleSetGrantsForUser,
  listMealRuleSetsForUser,
  listMealsForUser,
  revokeMealRuleSetGrantForUser,
  updateMealForUser,
  updateMealRuleSetForUser,
  upsertMealPlanForUser,
} from "@/server/db/meal-records";
import { canManageMeals } from "@/server/family/constants";
import { loadVisibleRecipeTitles } from "@/server/recipes/access";
import type { Family, FamilyMember } from "@/server/family/types";
import {
  availableRuleSetsOnDate,
  birthdaysOnDate,
  chooseRuleSet,
  DEFAULT_MEAL_SLOT,
  isMealPrepKind,
  isMealSlot,
  isMealTime,
  MEAL_PREP_EVENT_MINUTES,
  MEAL_PREP_KIND_LABELS,
  MEAL_PREP_TITLE_MAX_LENGTH,
  MEAL_REQUEST_NOTE_MAX_LENGTH,
  MEAL_INSTRUCTIONS_MAX_LENGTH,
  ruleSetAvailableOnDate,
  weekdayFromDateKey,
  type MealSlot,
} from "@/lib/meal-rules";
import type {
  Meal,
  MealInput,
  MealPlan,
  MealPlanInput,
  MealPrepItem,
  MealPrepItemInput,
  MealSuggestionRequest,
  MealSuggestionRequestInput,
  MealRuleSet,
  MealRuleSetGrant,
  MealRuleSetInput,
  MealsOverview,
} from "@/server/meals/types";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/tenancy/errors";

export type MealsService = ReturnType<typeof createMealsService>;

function requireUser(actor: Actor): string {
  if (!actor.userId) {
    throw new ForbiddenError("A signed-in user is required");
  }
  return actor.userId;
}

async function resolveFamily(userId: string, idOrSlug: string): Promise<Family> {
  const family = (await findFamilyForUser(userId, idOrSlug)) ?? (await getFamilyForUser(userId, idOrSlug));
  if (!family) {
    throw new NotFoundError("Family not found");
  }
  return family;
}

async function requireMember(userId: string, familyId: string): Promise<FamilyMember> {
  const membership = await getMembershipForUser(userId, familyId);
  if (!membership) {
    throw new NotFoundError("Family not found");
  }
  return membership;
}

async function requireMealParent(userId: string, familyId: string): Promise<FamilyMember> {
  const membership = await requireMember(userId, familyId);
  if (!canManageMeals(membership)) {
    throw new ForbiddenError("Only a parent or guardian can do that");
  }
  return membership;
}

function requireDateKey(value: string): string {
  if (!weekdayFromDateKey(value) && weekdayFromDateKey(value) !== 0) {
    throw new ValidationError("Use a date like 2026-12-28");
  }
  return value;
}

function normalizeName(value: string, label: string): string {
  const name = value.trim();
  if (!name) {
    throw new ValidationError(`${label} is required`);
  }
  if (name.length > 80) {
    throw new ValidationError(`${label} must be 80 characters or fewer`);
  }
  return name;
}

function normalizeDays(days: number[] | undefined): number[] {
  const unique = [...new Set((days ?? []).filter((day) => Number.isInteger(day) && day >= 0 && day <= 6))];
  unique.sort((left, right) => left - right);
  return unique;
}

function normalizeInstructions(value: string | undefined): string {
  const instructions = (value ?? "").trim();
  if (instructions.length > MEAL_INSTRUCTIONS_MAX_LENGTH) {
    throw new ValidationError(`Instructions must be ${MEAL_INSTRUCTIONS_MAX_LENGTH} characters or fewer`);
  }
  return instructions;
}

type ItemInput = { name: string; recipeId?: string | null };

function normalizeItems(items: ItemInput[] | undefined): ItemInput[] {
  return (items ?? [])
    .map((item) => ({ name: item.name.trim(), ...(item.recipeId ? { recipeId: item.recipeId } : {}) }))
    .filter((item) => item.name);
}

function linkedRecipeIds(items: ItemInput[]): string[] {
  return items.flatMap((item) => (item.recipeId ? [item.recipeId] : []));
}

/** Validates new recipe links. Links already on the meal survive, even while hidden. */
async function resolveItemLinks(
  userId: string,
  familyId: string,
  input: ItemInput[] | undefined,
  existing: ItemInput[] = [],
): Promise<ItemInput[]> {
  const items = normalizeItems(input);
  const known = new Set(linkedRecipeIds(existing));
  const wanted = linkedRecipeIds(items);
  const visible = await loadVisibleRecipeTitles(userId, familyId, [...wanted, ...known]);
  const hidden = existing.filter((item) => item.recipeId && !visible.has(item.recipeId) && !wanted.includes(item.recipeId));
  return items.map((item) => {
    if (item.recipeId) {
      if (!visible.has(item.recipeId) && !known.has(item.recipeId)) {
        throw new ValidationError("That recipe is not available");
      }
      return item;
    }
    // The editor never saw this link, so keep it in case the recipe is shared again.
    const index = hidden.findIndex((entry) => entry.name === item.name);
    if (index < 0) {
      return item;
    }
    const [match] = hidden.splice(index, 1);
    return { ...item, recipeId: match.recipeId };
  });
}

async function hideUnavailableLinks(userId: string, familyId: string, meals: Meal[]): Promise<Meal[]> {
  const ids = meals.flatMap((meal) => linkedRecipeIds(meal.items));
  if (ids.length === 0) {
    return meals;
  }
  const visible = await loadVisibleRecipeTitles(userId, familyId, ids);
  return meals.map((meal) => ({
    ...meal,
    items: meal.items.map(({ recipeId, ...item }) => (recipeId && visible.has(recipeId) ? { ...item, recipeId } : item)),
  }));
}

function defaultRuleSet(sets: MealRuleSet[]): MealRuleSet | null {
  return sets.find((set) => set.isDefault) ?? null;
}

function visibleMeals(meals: Meal[], personId: string, canManage: boolean): Meal[] {
  if (canManage) {
    return meals;
  }
  return meals.filter((meal) => meal.status === "accepted" || meal.createdByPersonId === personId);
}

function assertMealReady(items: Array<{ name: string }>) {
  if (!items.length) {
    throw new ValidationError("Add at least one thing to the meal");
  }
}

function normalizeTimeZone(value: string | undefined): string {
  const timeZone = value?.trim() || "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
  } catch {
    throw new ValidationError("Choose a valid time zone");
  }
  return timeZone;
}

function normalizePrepItem(input: MealPrepItemInput, date: string, fallbackTimeZone = "UTC") {
  if (!isMealPrepKind(input.kind)) {
    throw new ValidationError("Choose a prep step or a need");
  }
  const title = input.title.trim();
  if (!title) {
    throw new ValidationError("Description is required");
  }
  if (title.length > MEAL_PREP_TITLE_MAX_LENGTH) {
    throw new ValidationError(`Description must be ${MEAL_PREP_TITLE_MAX_LENGTH} characters or fewer`);
  }
  const time = input.time?.trim() || null;
  if (time && !isMealTime(time)) {
    throw new ValidationError("Use a time like 17:30");
  }
  if (input.addToCalendar && !time) {
    throw new ValidationError("Add a time before adding this to the calendar");
  }
  return {
    kind: input.kind,
    title,
    dueDate: requireDateKey(input.dueDate || date),
    time,
    timeZone: normalizeTimeZone(input.timeZone || fallbackTimeZone),
  };
}

function prepEventInput(
  item: ReturnType<typeof normalizePrepItem>,
  date: string,
  mealName: string | undefined,
  destination: "personal" | "family",
): CalendarEventInput {
  const [year, month, day] = item.dueDate.split("-").map(Number) as [number, number, number];
  const [hour, minute] = (item.time ?? "00:00").split(":").map(Number) as [number, number];
  const startsAt = zonedLocalToUtc(year, month, day, hour, minute, item.timeZone);
  const endsAt = new Date(startsAt.getTime() + MEAL_PREP_EVENT_MINUTES * 60_000);
  return {
    title: item.title,
    description: `${MEAL_PREP_KIND_LABELS[item.kind]} for ${mealName || "dinner"} on ${date}`,
    startsAt: startsAt.toISOString(),
    endsAt: endsAt.toISOString(),
    allDay: false,
    timeZone: item.timeZone,
    destination,
  };
}

async function dinnerOnDate(userId: string, familyId: string, date: string): Promise<MealPlan | null> {
  const plans = await listMealPlansForUser(userId, familyId, date, date);
  return plans.find((plan) => plan.slot === DEFAULT_MEAL_SLOT) ?? null;
}

/** Plans an accepted meal on the day it was requested for, when that day is still open. */
async function planRequestedMeal(userId: string, familyId: string, meal: Meal, plannedByPersonId: string) {
  const request = await findMealRequestForUser(userId, familyId, { mealId: meal.id });
  if (!request?.date || request.status !== "fulfilled") {
    return;
  }
  const date = request.date;
  if (await dinnerOnDate(userId, familyId, date)) {
    return;
  }
  const ruleSets = await listMealRuleSetsForUser(userId, familyId);
  let ruleSetId: string | null = null;
  if (ruleSets.length > 0) {
    const members = await listFamilyMembers(userId, familyId);
    const grants = await listMealRuleSetGrantsForUser(userId, familyId, date, date);
    const birthdayOnDate = birthdaysOnDate(
      members.map((member) => member.person.birthDate),
      date,
    );
    const chosen = chooseRuleSet(availableRuleSetsOnDate(ruleSets, date, { birthdayOnDate, grants }), meal.ruleSetId);
    if (!chosen) {
      return;
    }
    ruleSetId = chosen.id;
  }
  await upsertMealPlanForUser(userId, familyId, {
    date,
    slot: DEFAULT_MEAL_SLOT,
    mealId: meal.id,
    ruleSetId,
    plannedByPersonId,
  });
}

async function recordRequestResponse(
  userId: string,
  familyId: string,
  request: MealSuggestionRequest | null,
  meal: Meal,
  submitted: boolean,
) {
  if (request?.status === "open") {
    await updateOpenMealRequestForUser(userId, familyId, request.id, {
      status: submitted ? "fulfilled" : "open",
      mealId: meal.id,
    });
  }
  if (request && meal.status === "accepted") {
    await planRequestedMeal(userId, familyId, meal, meal.acceptedByPersonId ?? meal.createdByPersonId);
  }
}

export function createMealsService(
  deps: {
    calendar?: Pick<CalendarService, "createEvent" | "updateEvent" | "deleteEvent">;
    fields?: Pick<ReturnType<typeof createFieldsService>, "visibleImages" | "profileColors">;
  } = {},
) {
  function requireCalendar() {
    if (!deps.calendar) {
      throw new ValidationError("Calendar is not available");
    }
    return deps.calendar;
  }

  async function eventInputFor(
    userId: string,
    familyId: string,
    date: string,
    item: ReturnType<typeof normalizePrepItem>,
    destination: "personal" | "family",
  ) {
    const plan = await dinnerOnDate(userId, familyId, date);
    return prepEventInput(item, date, plan?.mealName, destination);
  }

  async function createPrepEvent(
    actor: Actor,
    userId: string,
    familyId: string,
    date: string,
    item: ReturnType<typeof normalizePrepItem>,
    destination: "personal" | "family",
  ): Promise<string> {
    const calendar = requireCalendar();
    const event = await calendar.createEvent(actor, familyId, await eventInputFor(userId, familyId, date, item, destination));
    if (!event) {
      throw new ValidationError("The calendar event could not be saved");
    }
    return event.id;
  }

  async function deletePrepEvent(actor: Actor, familyId: string, eventId: string) {
    try {
      await requireCalendar().deleteEvent(actor, familyId, eventId);
    } catch (error) {
      if (!(error instanceof NotFoundError)) {
        throw error;
      }
    }
  }

  async function requirePrepItem(userId: string, familyId: string, itemId: string) {
    const item = await getMealPrepItemForUser(userId, familyId, itemId);
    if (!item) {
      throw new NotFoundError("Prep item not found");
    }
    return item;
  }

  async function closeRequest(
    actor: Actor,
    familyIdOrSlug: string,
    requestId: string,
    status: "declined" | "cancelled",
  ): Promise<void> {
    const userId = requireUser(actor);
    const family = await resolveFamily(userId, familyIdOrSlug);
    const membership = await requireMember(userId, family.id);
    const request = await findMealRequestForUser(userId, family.id, { id: requestId });
    if (!request) {
      throw new NotFoundError("Request not found");
    }
    const allowed =
      status === "cancelled" ? canManageMeals(membership) : request.requestedOfPersonId === membership.personId;
    if (!allowed) {
      throw new ForbiddenError("You cannot change this request");
    }
    if (!(await updateOpenMealRequestForUser(userId, family.id, request.id, { status }))) {
      throw new ValidationError("This request is already closed");
    }
  }

  return {
    async overview(
      actor: Actor,
      familyIdOrSlug: string,
      range: { from: string; to: string },
    ): Promise<MealsOverview> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      const membership = await requireMember(userId, family.id);
      const person = await currentMealPerson(userId);
      if (!person) {
        throw new NotFoundError("Family not found");
      }
      const from = requireDateKey(range.from);
      const to = requireDateKey(range.to);
      const canManage = canManageMeals(membership);
      const [ruleSets, meals, plans, grants, prepItems, requests] = await Promise.all([
        listMealRuleSetsForUser(userId, family.id),
        listMealsForUser(userId, family.id),
        listMealPlansForUser(userId, family.id, from, to),
        listMealRuleSetGrantsForUser(userId, family.id, from, to),
        listMealPrepItemsForUser(userId, family.id, from, to),
        listActiveMealRequestsForUser(userId, family.id),
      ]);
      const shown = await hideUnavailableLinks(userId, family.id, visibleMeals(meals, person.id, canManage));
      const creators = shown.map((meal) => meal.createdByPersonId);
      const [images, colors] = deps.fields
        ? await Promise.all([deps.fields.visibleImages(actor, creators), deps.fields.profileColors(actor, creators)])
        : [new Map<string, string>(), new Map<string, string>()];
      return {
        canManage,
        viewerPersonId: person.id,
        defaultRuleSetId: defaultRuleSet(ruleSets)?.id ?? null,
        ruleSets,
        meals: shown.map((meal) => ({
          ...meal,
          createdByImage: images.get(meal.createdByPersonId) ?? null,
          createdByColor: colors.get(meal.createdByPersonId) ?? null,
        })),
        plans,
        grants,
        prepItems,
        requests: canManage ? requests : requests.filter((request) => request.requestedOfPersonId === person.id),
      };
    },

    async listRuleSets(actor: Actor, familyIdOrSlug: string): Promise<MealRuleSet[]> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      await requireMember(userId, family.id);
      return listMealRuleSetsForUser(userId, family.id);
    },

    async createRuleSet(actor: Actor, familyIdOrSlug: string, input: MealRuleSetInput): Promise<MealRuleSet> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      await requireMealParent(userId, family.id);
      const existing = await listMealRuleSetsForUser(userId, family.id);
      const isDefault = Boolean(input.isDefault) || existing.length === 0;
      return createMealRuleSetForUser(userId, family.id, {
        name: normalizeName(input.name, "Rule set name"),
        isDefault,
        daysOfWeek: normalizeDays(input.daysOfWeek),
        requiresPermission: Boolean(input.requiresPermission),
        birthdayOnly: Boolean(input.birthdayOnly),
        instructions: normalizeInstructions(input.instructions),
      });
    },

    async updateRuleSet(
      actor: Actor,
      familyIdOrSlug: string,
      ruleSetId: string,
      input: MealRuleSetInput,
    ): Promise<MealRuleSet> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      await requireMealParent(userId, family.id);
      const existing = await getMealRuleSetForUser(userId, family.id, ruleSetId);
      if (!existing) {
        throw new NotFoundError("Rule set not found");
      }
      const updated = await updateMealRuleSetForUser(userId, family.id, ruleSetId, {
        name: normalizeName(input.name, "Rule set name"),
        isDefault: input.isDefault ?? existing.isDefault,
        daysOfWeek: normalizeDays(input.daysOfWeek ?? existing.daysOfWeek),
        requiresPermission: input.requiresPermission ?? existing.requiresPermission,
        birthdayOnly: input.birthdayOnly ?? existing.birthdayOnly,
        instructions: input.instructions === undefined ? existing.instructions : normalizeInstructions(input.instructions),
      });
      if (!updated) {
        throw new NotFoundError("Rule set not found");
      }
      return updated;
    },

    async deleteRuleSet(actor: Actor, familyIdOrSlug: string, ruleSetId: string): Promise<void> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      await requireMealParent(userId, family.id);
      const deleted = await deleteMealRuleSetForUser(userId, family.id, ruleSetId);
      if (!deleted) {
        throw new NotFoundError("Rule set not found");
      }
    },

    async createMeal(actor: Actor, familyIdOrSlug: string, input: MealInput): Promise<Meal> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      const membership = await requireMember(userId, family.id);
      const person = await currentMealPerson(userId);
      if (!person) {
        throw new NotFoundError("Family not found");
      }
      const canManage = canManageMeals(membership);
      const ruleSets = await listMealRuleSetsForUser(userId, family.id);
      const requested = input.ruleSetId ? ruleSets.find((set) => set.id === input.ruleSetId) : null;
      if (input.ruleSetId && !requested) {
        throw new NotFoundError("Rule set not found");
      }
      const ruleSet = canManage ? (requested ?? defaultRuleSet(ruleSets)) : defaultRuleSet(ruleSets);
      const items = await resolveItemLinks(userId, family.id, input.items);
      const submit = Boolean(input.submit);
      if (submit) {
        assertMealReady(items);
      }
      const accepted = canManage && submit;
      let request: MealSuggestionRequest | null = null;
      if (input.requestId) {
        request = await findMealRequestForUser(userId, family.id, { id: input.requestId });
        if (!request || request.requestedOfPersonId !== person.id) {
          throw new NotFoundError("Request not found");
        }
        if (request.status !== "open") {
          throw new ValidationError("This request is already closed");
        }
      }
      const created = await createMealForUser(userId, family.id, {
        name: normalizeName(input.name, "Meal name"),
        status: accepted ? "accepted" : submit ? "pending" : "draft",
        ruleSetId: ruleSet?.id ?? null,
        createdByPersonId: person.id,
        acceptedByPersonId: accepted ? person.id : null,
        acceptedAt: accepted ? new Date() : null,
        items,
      });
      await recordRequestResponse(userId, family.id, request, created, submit);
      return created;
    },

    async updateMeal(actor: Actor, familyIdOrSlug: string, mealId: string, input: MealInput): Promise<Meal> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      const membership = await requireMember(userId, family.id);
      const person = await currentMealPerson(userId);
      if (!person) {
        throw new NotFoundError("Family not found");
      }
      const meal = await getMealForUser(userId, family.id, mealId);
      if (!meal) {
        throw new NotFoundError("Meal not found");
      }
      const canManage = canManageMeals(membership);
      const ownsDraft = meal.createdByPersonId === person.id && (meal.status === "draft" || meal.status === "rejected" || meal.status === "pending");
      if (!canManage && !ownsDraft) {
        throw new ForbiddenError("You cannot change this meal");
      }
      if (!canManage && meal.status === "accepted") {
        throw new ForbiddenError("You cannot change this meal");
      }
      const ruleSets = await listMealRuleSetsForUser(userId, family.id);
      const requested = input.ruleSetId ? ruleSets.find((set) => set.id === input.ruleSetId) : null;
      if (input.ruleSetId && !requested) {
        throw new NotFoundError("Rule set not found");
      }
      const ruleSet = canManage
        ? (requested ?? ruleSets.find((set) => set.id === meal.ruleSetId) ?? defaultRuleSet(ruleSets))
        : defaultRuleSet(ruleSets);
      const items = input.items ? await resolveItemLinks(userId, family.id, input.items, meal.items) : normalizeItems(meal.items);
      const submit = Boolean(input.submit);
      if (submit) {
        assertMealReady(items);
      }
      let status = meal.status;
      let acceptedByPersonId = meal.acceptedByPersonId;
      let acceptedAt = meal.acceptedAt ? new Date(meal.acceptedAt) : null;
      if (submit && canManage) {
        status = "accepted";
        acceptedByPersonId = person.id;
        acceptedAt = new Date();
      } else if (submit) {
        status = "pending";
        acceptedByPersonId = null;
        acceptedAt = null;
      } else if (!canManage && meal.status === "rejected") {
        status = "draft";
      }
      const updated = await updateMealForUser(userId, family.id, mealId, {
        name: input.name ? normalizeName(input.name, "Meal name") : meal.name,
        status,
        ruleSetId: ruleSet?.id ?? meal.ruleSetId,
        acceptedByPersonId,
        acceptedAt,
        items,
      });
      if (!updated) {
        throw new NotFoundError("Meal not found");
      }
      if (submit && meal.status !== "accepted") {
        const request = await findMealRequestForUser(userId, family.id, { mealId });
        await recordRequestResponse(userId, family.id, request, updated, true);
      }
      return (await hideUnavailableLinks(userId, family.id, [updated]))[0] ?? updated;
    },

    async submitMeal(actor: Actor, familyIdOrSlug: string, mealId: string): Promise<Meal> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      const meal = await getMealForUser(userId, family.id, mealId);
      if (!meal) {
        throw new NotFoundError("Meal not found");
      }
      return this.updateMeal(actor, familyIdOrSlug, mealId, {
        name: meal.name,
        items: meal.items,
        submit: true,
      });
    },

    async acceptMeal(actor: Actor, familyIdOrSlug: string, mealId: string): Promise<Meal> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      const membership = await requireMealParent(userId, family.id);
      const meal = await getMealForUser(userId, family.id, mealId);
      if (!meal) {
        throw new NotFoundError("Meal not found");
      }
      if (meal.status !== "pending" && meal.status !== "draft") {
        throw new ValidationError("Only a suggestion can be accepted");
      }
      assertMealReady(meal.items);
      const updated = await updateMealForUser(userId, family.id, mealId, {
        name: meal.name,
        status: "accepted",
        ruleSetId: meal.ruleSetId,
        acceptedByPersonId: membership.personId,
        acceptedAt: new Date(),
        items: normalizeItems(meal.items),
      });
      if (!updated) {
        throw new NotFoundError("Meal not found");
      }
      const request = await findMealRequestForUser(userId, family.id, { mealId });
      await recordRequestResponse(userId, family.id, request, updated, true);
      return (await hideUnavailableLinks(userId, family.id, [updated]))[0] ?? updated;
    },

    async rejectMeal(actor: Actor, familyIdOrSlug: string, mealId: string): Promise<Meal> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      await requireMealParent(userId, family.id);
      const meal = await getMealForUser(userId, family.id, mealId);
      if (!meal) {
        throw new NotFoundError("Meal not found");
      }
      if (meal.status !== "pending") {
        throw new ValidationError("Only a pending suggestion can be sent back");
      }
      const updated = await updateMealForUser(userId, family.id, mealId, {
        name: meal.name,
        status: "rejected",
        ruleSetId: meal.ruleSetId,
        acceptedByPersonId: null,
        acceptedAt: null,
        items: normalizeItems(meal.items),
      });
      if (!updated) {
        throw new NotFoundError("Meal not found");
      }
      return (await hideUnavailableLinks(userId, family.id, [updated]))[0] ?? updated;
    },

    async deleteMeal(actor: Actor, familyIdOrSlug: string, mealId: string): Promise<void> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      const membership = await requireMember(userId, family.id);
      const person = await currentMealPerson(userId);
      const meal = await getMealForUser(userId, family.id, mealId);
      if (!meal || !person) {
        throw new NotFoundError("Meal not found");
      }
      if (!canManageMeals(membership) && meal.createdByPersonId !== person.id) {
        throw new ForbiddenError("You cannot change this meal");
      }
      if (!canManageMeals(membership) && meal.status === "accepted") {
        throw new ForbiddenError("You cannot change this meal");
      }
      await deleteMealForUser(userId, family.id, mealId);
    },

    async setPlan(actor: Actor, familyIdOrSlug: string, input: MealPlanInput): Promise<MealPlan> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      const membership = await requireMealParent(userId, family.id);
      const date = requireDateKey(input.date);
      if (!isMealSlot(input.slot)) {
        throw new ValidationError("Choose breakfast, lunch, or dinner");
      }
      const meal = await getMealForUser(userId, family.id, input.mealId);
      if (!meal || meal.status !== "accepted") {
        throw new ValidationError("Choose a meal from the catalog");
      }
      const ruleSets = await listMealRuleSetsForUser(userId, family.id);
      const members = await listFamilyMembers(userId, family.id);
      const grants = await listMealRuleSetGrantsForUser(userId, family.id, date, date);
      const birthdayOnDate = birthdaysOnDate(
        members.map((member) => member.person.birthDate),
        date,
      );
      let ruleSet: MealRuleSet | null = null;
      if (input.ruleSetId) {
        ruleSet = ruleSets.find((set) => set.id === input.ruleSetId) ?? null;
        if (!ruleSet) {
          throw new NotFoundError("Rule set not found");
        }
        const granted = grants.some((grant) => grant.ruleSetId === ruleSet?.id && grant.date === date);
        if (!ruleSetAvailableOnDate(ruleSet, date, { birthdayOnDate, granted })) {
          throw new ValidationError("That rule set cannot be used on this date");
        }
      } else if (ruleSets.length > 0) {
        throw new ValidationError("Choose a rule set for this meal");
      }
      return upsertMealPlanForUser(userId, family.id, {
        date,
        slot: input.slot,
        mealId: meal.id,
        ruleSetId: ruleSet?.id ?? null,
        plannedByPersonId: membership.personId,
      });
    },

    async clearPlan(actor: Actor, familyIdOrSlug: string, dateKey: string, slot: string): Promise<void> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      await requireMealParent(userId, family.id);
      const date = requireDateKey(dateKey);
      if (!isMealSlot(slot)) {
        throw new ValidationError("Choose breakfast, lunch, or dinner");
      }
      await deleteMealPlanForUser(userId, family.id, date, slot as MealSlot);
    },

    async grantRuleSet(
      actor: Actor,
      familyIdOrSlug: string,
      ruleSetId: string,
      dateKey: string,
    ): Promise<MealRuleSetGrant> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      const membership = await requireMealParent(userId, family.id);
      const date = requireDateKey(dateKey);
      const ruleSet = await getMealRuleSetForUser(userId, family.id, ruleSetId);
      if (!ruleSet) {
        throw new NotFoundError("Rule set not found");
      }
      return grantMealRuleSetForUser(userId, family.id, {
        ruleSetId,
        date,
        grantedByPersonId: membership.personId,
      });
    },

    async createPrepItem(actor: Actor, familyIdOrSlug: string, input: MealPrepItemInput): Promise<MealPrepItem> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      const membership = await requireMealParent(userId, family.id);
      const date = requireDateKey(input.date);
      const item = normalizePrepItem(input, date);
      const calendarEventId = input.addToCalendar
        ? await createPrepEvent(actor, userId, family.id, date, item, input.destination ?? "family")
        : null;
      try {
        return await createMealPrepItemForUser(userId, family.id, {
          ...item,
          date,
          calendarEventId,
          createdByPersonId: membership.personId,
        });
      } catch (error) {
        if (calendarEventId) {
          await deletePrepEvent(actor, family.id, calendarEventId).catch(() => undefined);
        }
        throw error;
      }
    },

    async updatePrepItem(
      actor: Actor,
      familyIdOrSlug: string,
      itemId: string,
      input: MealPrepItemInput,
    ): Promise<MealPrepItem> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      await requireMealParent(userId, family.id);
      const existing = await requirePrepItem(userId, family.id, itemId);
      const item = normalizePrepItem(input, existing.date, existing.timeZone);
      const destination = input.destination ?? "family";
      const linked = Boolean(item.time) && (input.addToCalendar ?? Boolean(existing.calendarEventId));
      let calendarEventId = existing.calendarEventId;
      let createdEventId: string | null = null;
      if (calendarEventId && !linked) {
        await deletePrepEvent(actor, family.id, calendarEventId);
        calendarEventId = null;
      } else if (calendarEventId) {
        const changed =
          item.title !== existing.title ||
          item.kind !== existing.kind ||
          item.dueDate !== existing.dueDate ||
          item.time !== existing.time ||
          item.timeZone !== existing.timeZone;
        if (changed) {
          await requireCalendar().updateEvent(
            actor,
            family.id,
            calendarEventId,
            await eventInputFor(userId, family.id, existing.date, item, destination),
          );
        }
      } else if (linked) {
        createdEventId = await createPrepEvent(actor, userId, family.id, existing.date, item, destination);
        calendarEventId = createdEventId;
      }
      try {
        const updated = await updateMealPrepItemForUser(userId, family.id, itemId, { ...item, calendarEventId });
        if (!updated) {
          throw new NotFoundError("Prep item not found");
        }
        return updated;
      } catch (error) {
        if (createdEventId) {
          await deletePrepEvent(actor, family.id, createdEventId).catch(() => undefined);
        }
        throw error;
      }
    },

    async deletePrepItem(actor: Actor, familyIdOrSlug: string, itemId: string): Promise<void> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      await requireMealParent(userId, family.id);
      const existing = await requirePrepItem(userId, family.id, itemId);
      if (existing.calendarEventId) {
        await deletePrepEvent(actor, family.id, existing.calendarEventId);
      }
      await deleteMealPrepItemForUser(userId, family.id, itemId);
    },

    async listMyRequests(actor: Actor): Promise<MealSuggestionRequest[]> {
      const userId = requireUser(actor);
      const family = await getDefaultFamilyForUser(userId);
      const person = family ? await currentMealPerson(userId) : null;
      if (!family || !person) {
        return [];
      }
      return listOpenMealRequestsForPerson(userId, family.id, person.id);
    },

    async createRequest(
      actor: Actor,
      familyIdOrSlug: string,
      input: MealSuggestionRequestInput,
    ): Promise<MealSuggestionRequest> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      const membership = await requireMealParent(userId, family.id);
      if (input.personId === membership.personId) {
        throw new ValidationError("Choose another family member");
      }
      const members = await listFamilyMembers(userId, family.id);
      if (!members.some((member) => member.personId === input.personId)) {
        throw new NotFoundError("Family member not found");
      }
      const date = input.date ? requireDateKey(input.date) : null;
      const note = (input.note ?? "").trim();
      if (note.length > MEAL_REQUEST_NOTE_MAX_LENGTH) {
        throw new ValidationError(`Note must be ${MEAL_REQUEST_NOTE_MAX_LENGTH} characters or fewer`);
      }
      const open = await listOpenMealRequestsForPerson(userId, family.id, input.personId);
      if (open.some((request) => request.date === date)) {
        throw new ValidationError("This member already has an open request for that");
      }
      const request = await createMealRequestForUser(userId, family.id, {
        requestedByPersonId: membership.personId,
        requestedOfPersonId: input.personId,
        date,
        note,
      });
      pushMealRequest(request);
      return request;
    },

    async declineRequest(actor: Actor, familyIdOrSlug: string, requestId: string): Promise<void> {
      await closeRequest(actor, familyIdOrSlug, requestId, "declined");
    },

    async cancelRequest(actor: Actor, familyIdOrSlug: string, requestId: string): Promise<void> {
      await closeRequest(actor, familyIdOrSlug, requestId, "cancelled");
    },

    async revokeGrant(actor: Actor, familyIdOrSlug: string, ruleSetId: string, dateKey: string): Promise<void> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      await requireMealParent(userId, family.id);
      await revokeMealRuleSetGrantForUser(userId, family.id, ruleSetId, requireDateKey(dateKey));
    },
  };
}
