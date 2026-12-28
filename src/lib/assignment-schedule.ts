import type { RecurrenceCadence } from "@/server/assignments/constants";

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isIanaTimeZone(value: string): boolean {
  try {
    Intl.DateTimeFormat("en-US", { timeZone: value }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function isRecurrenceTime(value: string): boolean {
  return TIME_PATTERN.test(value);
}

type ZonedParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: number;
};

function zonedParts(date: Date, timeZone: string): ZonedParts {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const read = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  const weekdayLabel = read("weekday");
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(weekdayLabel);
  return {
    year: Number(read("year")),
    month: Number(read("month")),
    day: Number(read("day")),
    hour: Number(read("hour")),
    minute: Number(read("minute")),
    weekday: weekday >= 0 ? weekday : 0,
  };
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

export function zonedLocalToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): Date {
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, 0);
  const parts = zonedParts(new Date(utcGuess), timeZone);
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, 0);
  return new Date(utcGuess - (asUtc - utcGuess));
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function addLocalDays(parts: ZonedParts, days: number): ZonedParts {
  const utc = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days, 12, 0, 0));
  return {
    year: utc.getUTCFullYear(),
    month: utc.getUTCMonth() + 1,
    day: utc.getUTCDate(),
    hour: parts.hour,
    minute: parts.minute,
    weekday: utc.getUTCDay(),
  };
}

export function localTimeFromDeadline(deadline: Date, timeZone: string): string {
  const parts = zonedParts(deadline, timeZone);
  return `${pad(parts.hour)}:${pad(parts.minute)}`;
}

export function localWeekdayFromDeadline(deadline: Date, timeZone: string): number {
  return zonedParts(deadline, timeZone).weekday;
}

function occurrenceAfter(
  after: Date,
  cadence: RecurrenceCadence,
  weekday: number | null,
  time: string,
  timeZone: string,
): Date {
  const [hourText, minuteText] = time.split(":");
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const start = zonedParts(after, timeZone);

  if (cadence === "daily") {
    let next = addLocalDays({ ...start, hour, minute }, 1);
    let candidate = zonedLocalToUtc(next.year, next.month, next.day, hour, minute, timeZone);
    while (candidate.getTime() <= after.getTime()) {
      next = addLocalDays(next, 1);
      candidate = zonedLocalToUtc(next.year, next.month, next.day, hour, minute, timeZone);
    }
    return candidate;
  }

  if (cadence === "weekly") {
    const target = weekday ?? start.weekday;
    let next = { ...start, hour, minute };
    for (let i = 0; i < 8; i += 1) {
      next = addLocalDays(next, 1);
      const candidate = zonedLocalToUtc(next.year, next.month, next.day, hour, minute, timeZone);
      if (zonedParts(candidate, timeZone).weekday === target && candidate.getTime() > after.getTime()) {
        return candidate;
      }
    }
  }

  let month = start.month + 1;
  let year = start.year;
  if (month > 12) {
    month = 1;
    year += 1;
  }
  const day = Math.min(start.day, daysInMonth(year, month));
  let candidate = zonedLocalToUtc(year, month, day, hour, minute, timeZone);
  while (candidate.getTime() <= after.getTime()) {
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
    const clamped = Math.min(start.day, daysInMonth(year, month));
    candidate = zonedLocalToUtc(year, month, clamped, hour, minute, timeZone);
  }
  return candidate;
}

export function nextOccurrence(input: {
  deadline: Date;
  cadence: RecurrenceCadence;
  weekday: number | null;
  time: string;
  timeZone: string;
  now?: Date;
}): Date {
  const time = input.time || localTimeFromDeadline(input.deadline, input.timeZone);
  let next = occurrenceAfter(input.deadline, input.cadence, input.weekday, time, input.timeZone);
  const floor = input.now ?? new Date();
  while (next.getTime() <= floor.getTime()) {
    next = occurrenceAfter(next, input.cadence, input.weekday, time, input.timeZone);
  }
  return next;
}

export function reminderDueAt(deadline: Date, reminderBeforeMinutes: number): Date {
  return new Date(deadline.getTime() - reminderBeforeMinutes * 60_000);
}

export function isReminderActive(input: {
  deadline: Date | null;
  reminderBeforeMinutes: number | null;
  reminderDismissedAt: Date | string | null;
  status: string;
  now?: Date;
}): boolean {
  if (!input.deadline || input.reminderBeforeMinutes == null || input.reminderDismissedAt) {
    return false;
  }
  if (input.status === "completed" || input.status === "cancelled" || input.status === "closed") {
    return false;
  }
  const now = input.now ?? new Date();
  return reminderDueAt(input.deadline, input.reminderBeforeMinutes).getTime() <= now.getTime();
}
