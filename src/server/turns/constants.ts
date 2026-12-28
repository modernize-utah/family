export const TURN_INTERVALS = ["once", "daily", "weekly", "monthly", "yearly", "other"] as const;
export const RESPONSIBILITY_INTERVALS = ["once", "daily", "weekly", "monthly", "yearly"] as const;
export const TURN_EVENT_KINDS = ["next", "skip", "goto", "completion", "reset"] as const;
export const TURN_KINDS = ["turn", "responsibility"] as const;
export const RESPONSIBILITY_PRIORITIES = ["Urgent", "High", "Normal", "Can Wait", "Low"] as const;
export const DAILY_WHEN_VALUES = [0, 1, 2] as const;

export type TurnInterval = (typeof TURN_INTERVALS)[number];
export type ResponsibilityInterval = (typeof RESPONSIBILITY_INTERVALS)[number];
export type TurnEventKind = (typeof TURN_EVENT_KINDS)[number];
export type TurnKind = (typeof TURN_KINDS)[number];
export type ResponsibilityPriority = (typeof RESPONSIBILITY_PRIORITIES)[number];
export type DailyWhenValue = (typeof DAILY_WHEN_VALUES)[number];

export const WEEKDAY_LABELS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
export const DAILY_WHEN_LABELS = ["Morning", "Afternoon", "Evening"] as const;
export const MONTH_LABELS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export const INTERVAL_LABELS: Record<TurnInterval, string> = {
  once: "One Time",
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
  yearly: "Yearly",
  other: "Other",
};

export function isTurnInterval(value: string): value is TurnInterval {
  return (TURN_INTERVALS as readonly string[]).includes(value);
}

export function isResponsibilityInterval(value: string): value is ResponsibilityInterval {
  return (RESPONSIBILITY_INTERVALS as readonly string[]).includes(value);
}

export function isTurnEventKind(value: string): value is TurnEventKind {
  return (TURN_EVENT_KINDS as readonly string[]).includes(value);
}

export function isTurnKind(value: string): value is TurnKind {
  return (TURN_KINDS as readonly string[]).includes(value);
}

export function isWeekday(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value <= 6;
}

export function isDailyWhen(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value <= 2;
}

export function isMonthDay(value: number): boolean {
  return Number.isInteger(value) && value >= 1 && value <= 31;
}

export function isYearMonth(value: number): boolean {
  return Number.isInteger(value) && value >= 1 && value <= 12;
}

export function isResponsibilityPriority(value: string): value is ResponsibilityPriority {
  return (RESPONSIBILITY_PRIORITIES as readonly string[]).includes(value);
}

export function intervalDisplay(interval: TurnInterval, intervalLabel = ""): string {
  if (interval === "other") {
    return intervalLabel || "Other";
  }
  return INTERVAL_LABELS[interval];
}
