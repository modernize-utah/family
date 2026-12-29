import type { MealPrepKind, MealRequestStatus, MealSlot, MealStatus } from "@/lib/meal-rules";

export type MealRuleSet = {
  id: string;
  familyId: string;
  name: string;
  isDefault: boolean;
  daysOfWeek: number[];
  requiresPermission: boolean;
  birthdayOnly: boolean;
  instructions: string;
};

export type MealItem = {
  id: string;
  mealId: string;
  name: string;
  recipeId?: string | null;
};

export type MealItemInput = { name: string; recipeId?: string | null };

export type Meal = {
  id: string;
  familyId: string;
  name: string;
  status: MealStatus;
  ruleSetId: string | null;
  createdByPersonId: string;
  createdByName: string;
  createdByImage?: string | null;
  createdByColor?: string | null;
  acceptedByPersonId: string | null;
  acceptedAt: string | null;
  items: MealItem[];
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
  instructions?: string;
};

export type MealInput = {
  name: string;
  ruleSetId?: string | null;
  items?: MealItemInput[];
  submit?: boolean;
  requestId?: string | null;
};

export type MealPlanInput = {
  date: string;
  slot: string;
  mealId: string;
  ruleSetId?: string | null;
};

export type MealPrepItem = {
  id: string;
  familyId: string;
  date: string;
  kind: MealPrepKind;
  title: string;
  dueDate: string;
  time: string | null;
  timeZone: string;
  calendarEventId: string | null;
  createdByPersonId: string | null;
};

export type MealPrepItemInput = {
  date: string;
  kind: string;
  title: string;
  dueDate?: string;
  time?: string | null;
  timeZone?: string;
  addToCalendar?: boolean;
  destination?: "personal" | "family";
};

export type MealSuggestionRequest = {
  id: string;
  familyId: string;
  requestedByPersonId: string;
  requestedByName: string;
  requestedOfPersonId: string;
  requestedOfName: string;
  date: string | null;
  note: string;
  status: MealRequestStatus;
  mealId: string | null;
  createdAt: string;
};

export type MealSuggestionRequestInput = {
  personId: string;
  date?: string | null;
  note?: string;
};

export type MealsOverview = {
  canManage: boolean;
  viewerPersonId: string;
  defaultRuleSetId: string | null;
  ruleSets: MealRuleSet[];
  meals: Meal[];
  plans: MealPlan[];
  grants: MealRuleSetGrant[];
  prepItems: MealPrepItem[];
  requests: MealSuggestionRequest[];
};
