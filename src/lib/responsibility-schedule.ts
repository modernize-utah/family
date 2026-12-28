import { zonedLocalToUtc } from "@/lib/assignment-schedule";
import type { TurnInterval } from "@/server/turns/constants";

export type ReminderOption = {
  minutes: number;
  label: string;
};

const DAILY_WHEN_TIMES = [
  { hour: 9, minute: 0 },
  { hour: 14, minute: 0 },
  { hour: 19, minute: 0 },
] as const;

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function dateOnly(year: number, month: number, day: number): string {
  return `${year}-${pad(month)}-${pad(day)}`;
}

function parseDateOnly(value: string): { year: number; month: number; day: number } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) {
    return null;
  }
  return { year, month, day };
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function localParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const read = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(read("weekday"));
  return {
    year: Number(read("year")),
    month: Number(read("month")),
    day: Number(read("day")),
    weekday: weekday >= 0 ? weekday : 0,
    hour: Number(read("hour")),
    minute: Number(read("minute")),
  };
}

function addDays(year: number, month: number, day: number, amount: number) {
  const utc = new Date(Date.UTC(year, month - 1, day + amount, 12, 0, 0));
  return {
    year: utc.getUTCFullYear(),
    month: utc.getUTCMonth() + 1,
    day: utc.getUTCDate(),
    weekday: utc.getUTCDay(),
  };
}

export function nextMatchingDate(input: {
  interval: TurnInterval | string;
  whenValue: number | null;
  timeZone?: string;
  now?: Date;
}): string | null {
  if (input.interval === "once" || input.whenValue == null) {
    return null;
  }
  const timeZone = input.timeZone || "UTC";
  const now = input.now ?? new Date();
  const today = localParts(now, timeZone);

  if (input.interval === "daily") {
    const slot = DAILY_WHEN_TIMES[input.whenValue] ?? DAILY_WHEN_TIMES[0];
    const dueToday = zonedLocalToUtc(today.year, today.month, today.day, slot.hour, slot.minute, timeZone);
    if (dueToday.getTime() > now.getTime()) {
      return dateOnly(today.year, today.month, today.day);
    }
    const tomorrow = addDays(today.year, today.month, today.day, 1);
    return dateOnly(tomorrow.year, tomorrow.month, tomorrow.day);
  }

  if (input.interval === "weekly") {
    for (let offset = 0; offset < 7; offset += 1) {
      const candidate = addDays(today.year, today.month, today.day, offset);
      if (candidate.weekday === input.whenValue) {
        return dateOnly(candidate.year, candidate.month, candidate.day);
      }
    }
  }

  if (input.interval === "monthly") {
    const thisMonthDay = Math.min(input.whenValue, daysInMonth(today.year, today.month));
    if (thisMonthDay >= today.day) {
      return dateOnly(today.year, today.month, thisMonthDay);
    }
    const month = today.month === 12 ? 1 : today.month + 1;
    const year = today.month === 12 ? today.year + 1 : today.year;
    return dateOnly(year, month, Math.min(input.whenValue, daysInMonth(year, month)));
  }

  if (input.interval === "yearly") {
    if (today.month === input.whenValue) {
      return dateOnly(today.year, today.month, today.day);
    }
    if (today.month < input.whenValue) {
      return dateOnly(today.year, input.whenValue, 1);
    }
    return dateOnly(today.year + 1, input.whenValue, 1);
  }

  return dateOnly(today.year, today.month, today.day);
}

export function followingOccurrenceDate(input: {
  interval: TurnInterval | string;
  whenValue: number | null;
  nextDate: string | null;
  timeZone?: string;
}): string | null {
  if (input.interval === "once" || !input.nextDate) {
    return input.nextDate;
  }
  const parsed = parseDateOnly(input.nextDate);
  if (!parsed) {
    return input.nextDate;
  }
  if (input.interval === "daily") {
    const next = addDays(parsed.year, parsed.month, parsed.day, 1);
    return dateOnly(next.year, next.month, next.day);
  }
  if (input.interval === "weekly") {
    const next = addDays(parsed.year, parsed.month, parsed.day, 7);
    return dateOnly(next.year, next.month, next.day);
  }
  if (input.interval === "monthly") {
    const month = parsed.month === 12 ? 1 : parsed.month + 1;
    const year = parsed.month === 12 ? parsed.year + 1 : parsed.year;
    const day = Math.min(input.whenValue ?? parsed.day, daysInMonth(year, month));
    return dateOnly(year, month, day);
  }
  if (input.interval === "yearly") {
    const month = input.whenValue ?? parsed.month;
    return dateOnly(parsed.year + 1, month, Math.min(parsed.day, daysInMonth(parsed.year + 1, month)));
  }
  const next = addDays(parsed.year, parsed.month, parsed.day, 7);
  return dateOnly(next.year, next.month, next.day);
}

export function responsibilityDueAt(input: {
  interval: TurnInterval | string;
  whenValue: number | null;
  nextDate: string | null;
  deadline: Date | string | null;
  timeZone?: string;
}): Date | null {
  if (input.interval === "once") {
    if (!input.deadline) {
      return null;
    }
    const date = input.deadline instanceof Date ? input.deadline : new Date(input.deadline);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (!input.nextDate) {
    return null;
  }
  const parsed = parseDateOnly(input.nextDate);
  if (!parsed) {
    return null;
  }
  const timeZone = input.timeZone || "UTC";
  if (input.interval === "daily") {
    const slot = DAILY_WHEN_TIMES[input.whenValue ?? 0] ?? DAILY_WHEN_TIMES[0];
    return zonedLocalToUtc(parsed.year, parsed.month, parsed.day, slot.hour, slot.minute, timeZone);
  }
  return zonedLocalToUtc(parsed.year, parsed.month, parsed.day, 9, 0, timeZone);
}

export function reminderOptionsFor(input: {
  interval: TurnInterval | string;
  whenValue: number | null;
  nextDate: string | null;
  deadline: string | null;
}): ReminderOption[] {
  if (input.interval === "once") {
    if (!input.deadline) {
      return [];
    }
    return [
      { minutes: 15, label: "15 minutes before" },
      { minutes: 60, label: "1 hour before" },
      { minutes: 1440, label: "1 day before" },
      { minutes: 10080, label: "1 week before" },
    ];
  }
  if (input.whenValue == null || !input.nextDate) {
    return [];
  }
  if (input.interval === "daily") {
    return [
      { minutes: 15, label: "15 minutes before" },
      { minutes: 30, label: "30 minutes before" },
      { minutes: 60, label: "1 hour before" },
    ];
  }
  if (input.interval === "weekly") {
    return [
      { minutes: 60, label: "1 hour before" },
      { minutes: 1440, label: "1 day before" },
    ];
  }
  if (input.interval === "monthly") {
    return [
      { minutes: 1440, label: "1 day before" },
      { minutes: 4320, label: "3 days before" },
      { minutes: 10080, label: "1 week before" },
    ];
  }
  if (input.interval === "yearly") {
    return [
      { minutes: 10080, label: "1 week before" },
      { minutes: 20160, label: "2 weeks before" },
      { minutes: 43200, label: "30 days before" },
    ];
  }
  return [
    { minutes: 60, label: "1 hour before" },
    { minutes: 1440, label: "1 day before" },
  ];
}
