export const TURN_INTERVALS = ["daily", "weekly", "monthly", "yearly", "other"] as const;
export const TURN_EVENT_KINDS = ["next", "skip", "goto", "completion", "reset"] as const;
export const TURN_KINDS = ["turn", "responsibility"] as const;
export const RESPONSIBILITY_PRIORITIES = ["Urgent", "High", "Normal", "Can Wait", "Low"] as const;

export type TurnInterval = (typeof TURN_INTERVALS)[number];
export type TurnEventKind = (typeof TURN_EVENT_KINDS)[number];
export type TurnKind = (typeof TURN_KINDS)[number];
export type ResponsibilityPriority = (typeof RESPONSIBILITY_PRIORITIES)[number];

export const WEEKDAY_LABELS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

export function isTurnInterval(value: string): value is TurnInterval {
  return (TURN_INTERVALS as readonly string[]).includes(value);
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

export function isResponsibilityPriority(value: string): value is ResponsibilityPriority {
  return (RESPONSIBILITY_PRIORITIES as readonly string[]).includes(value);
}
