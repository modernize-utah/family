import type { Actor } from "@/server/auth/actor";
import { findFamilyForUser, getFamilyForUser, getMembershipForUser, listFamilyMembers } from "@/server/db/family-records";
import {
  createMealForUser,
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
import type { Family, FamilyMember } from "@/server/family/types";
import {
  birthdaysOnDate,
  isMealSlot,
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

function normalizeItems(items: Array<{ name: string }> | undefined) {
  return (items ?? []).map((item) => ({ name: item.name.trim() })).filter((item) => item.name);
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

export function createMealsService() {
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
      const [ruleSets, meals, plans, grants] = await Promise.all([
        listMealRuleSetsForUser(userId, family.id),
        listMealsForUser(userId, family.id),
        listMealPlansForUser(userId, family.id, from, to),
        listMealRuleSetGrantsForUser(userId, family.id, from, to),
      ]);
      return {
        canManage,
        defaultRuleSetId: defaultRuleSet(ruleSets)?.id ?? null,
        ruleSets,
        meals: visibleMeals(meals, person.id, canManage),
        plans,
        grants,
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
      const items = normalizeItems(input.items);
      const submit = Boolean(input.submit);
      if (submit) {
        assertMealReady(items);
      }
      const accepted = canManage && submit;
      return createMealForUser(userId, family.id, {
        name: normalizeName(input.name, "Meal name"),
        status: accepted ? "accepted" : submit ? "pending" : "draft",
        ruleSetId: ruleSet?.id ?? null,
        createdByPersonId: person.id,
        acceptedByPersonId: accepted ? person.id : null,
        acceptedAt: accepted ? new Date() : null,
        items,
      });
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
      const items = input.items ? normalizeItems(input.items) : meal.items.map((item) => ({ name: item.name }));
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
      return updated;
    },

    async submitMeal(actor: Actor, familyIdOrSlug: string, mealId: string): Promise<Meal> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      const meal = await getMealForUser(userId, family.id, mealId);
      if (!meal) {
        throw new NotFoundError("Meal not found");
      }
      return createMealsService().updateMeal(actor, familyIdOrSlug, mealId, {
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
        items: meal.items.map((item) => ({ name: item.name })),
      });
      if (!updated) {
        throw new NotFoundError("Meal not found");
      }
      return updated;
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
        items: meal.items.map((item) => ({ name: item.name })),
      });
      if (!updated) {
        throw new NotFoundError("Meal not found");
      }
      return updated;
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

    async revokeGrant(actor: Actor, familyIdOrSlug: string, ruleSetId: string, dateKey: string): Promise<void> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      await requireMealParent(userId, family.id);
      await revokeMealRuleSetGrantForUser(userId, family.id, ruleSetId, requireDateKey(dateKey));
    },
  };
}
