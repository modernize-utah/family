export const MEAL_SLOTS = ["breakfast", "lunch", "dinner"] as const;
export type MealSlot = (typeof MEAL_SLOTS)[number];

export const MEAL_STATUSES = ["draft", "pending", "accepted", "rejected"] as const;
export type MealStatus = (typeof MEAL_STATUSES)[number];

export const MEAL_INSTRUCTIONS_MAX_LENGTH = 4000;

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
