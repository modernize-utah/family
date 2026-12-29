import type { MealRuleKind, MealSlot, MealStatus } from "@/lib/meal-rules";

export type MealRule = {
  id: string;
  familyId: string;
  ruleSetId: string;
  kind: MealRuleKind;
  label: string;
};

export type MealRuleSet = {
  id: string;
  familyId: string;
  name: string;
  isDefault: boolean;
  daysOfWeek: number[];
  requiresPermission: boolean;
  birthdayOnly: boolean;
  rules: MealRule[];
};

export type MealItem = {
  id: string;
  mealId: string;
  name: string;
  requirementLabel: string;
};

export type Meal = {
  id: string;
  familyId: string;
  name: string;
  status: MealStatus;
  ruleSetId: string | null;
  createdByPersonId: string;
  createdByName: string;
  acceptedByPersonId: string | null;
  acceptedAt: string | null;
  items: MealItem[];
  forbidChecks: string[];
  createdAt: string;
  updatedAt: string;
};

export type MealPlan = {
  id: string;
  familyId: string;
  date: string;
  slot: MealSlot;
  mealId: string;
  mealName: string;
  ruleSetId: string | null;
  plannedByPersonId: string;
};

export type MealRuleSetGrant = {
  id: string;
  familyId: string;
  ruleSetId: string;
  date: string;
  grantedByPersonId: string;
};

export type MealRuleSetInput = {
  name: string;
  isDefault?: boolean;
  daysOfWeek?: number[];
  requiresPermission?: boolean;
  birthdayOnly?: boolean;
  rules?: Array<{ kind: string; label: string }>;
};

export type MealInput = {
  name: string;
  ruleSetId?: string | null;
  items?: Array<{ name: string; requirementLabel?: string }>;
  forbidChecks?: string[];
  submit?: boolean;
};

export type MealPlanInput = {
  date: string;
  slot: string;
  mealId: string;
  ruleSetId?: string | null;
};

export type MealsOverview = {
  canManage: boolean;
  defaultRuleSetId: string | null;
  ruleSets: MealRuleSet[];
  meals: Meal[];
  plans: MealPlan[];
  grants: MealRuleSetGrant[];
};
