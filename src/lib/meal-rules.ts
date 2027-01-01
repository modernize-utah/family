import { birthMonthDay } from "@/lib/birth-date";
import { addDays, localDateKey, parseDateKey } from "@/lib/calendar-view";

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
  return birthDates.some((birthDate) => birthMonthDay(birthDate) === monthDay);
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

export const DEFAULT_MEAL_SLOT: MealSlot = "dinner";

export const MEAL_PREP_KINDS = ["prep", "need"] as const;
export type MealPrepKind = (typeof MEAL_PREP_KINDS)[number];
export const MEAL_PREP_KIND_LABELS: Record<MealPrepKind, string> = { prep: "Prep step", need: "Need" };
export const MEAL_PREP_TITLE_MAX_LENGTH = 200;
export const MEAL_PREP_EVENT_MINUTES = 30;
export const MEAL_REQUEST_NOTE_MAX_LENGTH = 500;

export const MEAL_REQUEST_STATUSES = ["open", "fulfilled", "declined", "cancelled"] as const;
export type MealRequestStatus = (typeof MEAL_REQUEST_STATUSES)[number];

export function isMealPrepKind(value: string): value is MealPrepKind {
  return (MEAL_PREP_KINDS as readonly string[]).includes(value);
}

export function isMealRequestStatus(value: string): value is MealRequestStatus {
  return (MEAL_REQUEST_STATUSES as readonly string[]).includes(value);
}

export function isMealTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

/** The Monday through Sunday date keys of the week containing `day`. */
export function mealWeekKeys(day: Date): string[] {
  const monday = addDays(day, -((day.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, index) => localDateKey(addDays(monday, index)));
}

export function formatMealDate(dateKey: string, style: "short" | "long" = "short"): string {
  const date = parseDateKey(dateKey);
  if (!date) {
    return dateKey;
  }
  return date.toLocaleDateString(undefined, { weekday: style, month: style, day: "numeric" });
}

export function mealRequestSummary(request: { requestedByName: string; date: string | null }) {
  const from = request.requestedByName || "A family member";
  return request.date
    ? `${from} asked you for a dinner suggestion for ${formatMealDate(request.date)}`
    : `${from} asked you for a dinner suggestion`;
}

export function formatMealTime(time: string): string {
  const [hour, minute] = time.split(":").map(Number);
  return new Date(2000, 0, 1, hour ?? 0, minute ?? 0).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
}

type ChoosableRuleSet = MealRuleSetAvailability & { id: string; isDefault: boolean };

export function availableRuleSetsOnDate<T extends ChoosableRuleSet>(
  ruleSets: T[],
  dateKey: string,
  options: { birthdayOnDate: boolean; grants: Array<{ ruleSetId: string; date: string }> },
): T[] {
  return ruleSets.filter((ruleSet) =>
    ruleSetAvailableOnDate(ruleSet, dateKey, {
      birthdayOnDate: options.birthdayOnDate,
      granted: options.grants.some((grant) => grant.ruleSetId === ruleSet.id && grant.date === dateKey),
    }),
  );
}

/** Prefers the meal's own rule set, then the default, then any available set. */
export function chooseRuleSet<T extends ChoosableRuleSet>(available: T[], preferredId: string | null): T | null {
  return (
    available.find((ruleSet) => ruleSet.id === preferredId) ??
    available.find((ruleSet) => ruleSet.isDefault) ??
    available[0] ??
    null
  );
}
