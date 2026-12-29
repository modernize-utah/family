export const MEAL_SLOTS = ["breakfast", "lunch", "dinner"] as const;
export type MealSlot = (typeof MEAL_SLOTS)[number];

export const MEAL_STATUSES = ["draft", "pending", "accepted", "rejected"] as const;
export type MealStatus = (typeof MEAL_STATUSES)[number];

export const MEAL_RULE_KINDS = ["require", "forbid"] as const;
export type MealRuleKind = (typeof MEAL_RULE_KINDS)[number];

export type MealRuleLike = {
  kind: string;
  label: string;
};

export type MealItemLike = {
  name: string;
  requirementLabel?: string | null;
};

export type MealLike = {
  items: MealItemLike[];
  forbidChecks: string[];
};

export type MealRuleSetAvailability = {
  daysOfWeek: number[];
  requiresPermission: boolean;
  birthdayOnly: boolean;
};

export function isMealSlot(value: string): value is MealSlot {
  return (MEAL_SLOTS as readonly string[]).includes(value);
}

export function isMealStatus(value: string): value is MealStatus {
  return (MEAL_STATUSES as readonly string[]).includes(value);
}

export function isMealRuleKind(value: string): value is MealRuleKind {
  return (MEAL_RULE_KINDS as readonly string[]).includes(value);
}

export function normalizeMealLabel(value: string): string {
  return value.trim().toLowerCase();
}

export function mealSatisfiesRuleSet(meal: MealLike, rules: MealRuleLike[]): boolean {
  const tagged = new Set(
    meal.items
      .map((item) => normalizeMealLabel(item.requirementLabel ?? ""))
      .filter(Boolean),
  );
  const checks = new Set(meal.forbidChecks.map((label) => normalizeMealLabel(label)).filter(Boolean));
  for (const rule of rules) {
    const label = normalizeMealLabel(rule.label);
    if (!label) {
      continue;
    }
    if (rule.kind === "require" && !tagged.has(label)) {
      return false;
    }
    if (rule.kind === "forbid" && !checks.has(label)) {
      return false;
    }
  }
  return true;
}

export function weekdayFromDateKey(dateKey: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) {
    return null;
  }
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (
    date.getFullYear() !== Number(match[1]) ||
    date.getMonth() !== Number(match[2]) - 1 ||
    date.getDate() !== Number(match[3])
  ) {
    return null;
  }
  return date.getDay();
}

export function monthDayFromDateKey(dateKey: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) {
    return null;
  }
  return `${match[2]}-${match[3]}`;
}

export function birthdaysOnDate(birthDates: Array<string | null | undefined>, dateKey: string): boolean {
  const monthDay = monthDayFromDateKey(dateKey);
  if (!monthDay) {
    return false;
  }
  return birthDates.some((birthDate) => Boolean(birthDate && birthDate.slice(5, 10) === monthDay));
}

export function ruleSetAvailableOnDate(
  ruleSet: MealRuleSetAvailability,
  dateKey: string,
  options: { birthdayOnDate: boolean; granted: boolean },
): boolean {
  const weekday = weekdayFromDateKey(dateKey);
  if (weekday === null) {
    return false;
  }
  if (ruleSet.daysOfWeek.length > 0 && !ruleSet.daysOfWeek.includes(weekday)) {
    return false;
  }
  if (ruleSet.birthdayOnly && !options.birthdayOnDate) {
    return false;
  }
  if (ruleSet.requiresPermission && !options.granted) {
    return false;
  }
  return true;
}
