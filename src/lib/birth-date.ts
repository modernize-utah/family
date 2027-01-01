export type BirthDateParts = {
  year: string;
  month: string;
  day: string;
};

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const FULL = /^(\d{4})-(\d{2})-(\d{2})$/;
const YEAR_MONTH = /^(\d{4})-(\d{2})$/;
const YEAR = /^(\d{4})$/;
const MONTH_DAY = /^--(\d{2})-(\d{2})$/;
const MONTH = /^--(\d{2})$/;

function pad(value: string) {
  return value.padStart(2, "0");
}

function daysInMonth(year: number | null, month: number) {
  if (month === 2) {
    if (year === null) return 29;
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    return leap ? 29 : 28;
  }
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

function validParts(year: number | null, month: number | null, day: number | null) {
  if (year !== null && (year < 1 || year > 9999)) return false;
  if (month !== null && (month < 1 || month > 12)) return false;
  if (day !== null) {
    if (month === null) return false;
    if (day < 1 || day > daysInMonth(year, month)) return false;
  }
  return year !== null || month !== null;
}

export function parseBirthDateParts(value: string | null | undefined): BirthDateParts {
  const raw = value?.trim() ?? "";
  const full = FULL.exec(raw);
  if (full) return { year: full[1]!, month: full[2]!, day: full[3]! };
  const yearMonth = YEAR_MONTH.exec(raw);
  if (yearMonth) return { year: yearMonth[1]!, month: yearMonth[2]!, day: "" };
  const year = YEAR.exec(raw);
  if (year) return { year: year[1]!, month: "", day: "" };
  const monthDay = MONTH_DAY.exec(raw);
  if (monthDay) return { year: "", month: monthDay[1]!, day: monthDay[2]! };
  const month = MONTH.exec(raw);
  if (month) return { year: "", month: month[1]!, day: "" };
  return { year: "", month: "", day: "" };
}

export function composeBirthDate(parts: BirthDateParts): string | null {
  const year = parts.year.trim();
  const month = parts.month.trim();
  const day = parts.day.trim();
  if (!year && !month && !day) return null;
  if (day && !month) return null;
  if (year && !/^\d{4}$/.test(year)) return null;
  const yearNum = year ? Number(year) : null;
  const monthNum = month ? Number(month) : null;
  const dayNum = day ? Number(day) : null;
  if (!validParts(yearNum, monthNum, dayNum)) return null;
  if (year && month && day) return `${year}-${pad(month)}-${pad(day)}`;
  if (year && month) return `${year}-${pad(month)}`;
  if (year) return year;
  if (month && day) return `--${pad(month)}-${pad(day)}`;
  if (month) return `--${pad(month)}`;
  return null;
}

export function normalizeBirthDateValue(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const raw = value.trim();
  if (!raw) return null;
  const composed = composeBirthDate(parseBirthDateParts(raw));
  if (!composed || composed !== raw) {
    throw new Error("Birth date must be a year, year and month, full date, or month and day");
  }
  return composed;
}

export function formatBirthDate(value: string | null | undefined): string {
  const parts = parseBirthDateParts(value);
  const monthName = parts.month ? MONTHS[Number(parts.month) - 1] : "";
  if (parts.year && parts.month && parts.day) return `${monthName} ${Number(parts.day)}, ${parts.year}`;
  if (parts.year && parts.month) return `${monthName} ${parts.year}`;
  if (parts.year) return parts.year;
  if (parts.month && parts.day) return `${monthName} ${Number(parts.day)}`;
  if (parts.month) return monthName ?? "";
  return value?.trim() ?? "";
}

function sortKey(value: string | null | undefined) {
  const parts = parseBirthDateParts(value);
  if (!parts.year) return null;
  return `${parts.year}-${parts.month || "00"}-${parts.day || "00"}`;
}

/** Oldest first. People without a birth year sort after dated people. */
export function compareBirthDatesOldestFirst(left: string | null | undefined, right: string | null | undefined) {
  const leftKey = sortKey(left);
  const rightKey = sortKey(right);
  if (leftKey && rightKey && leftKey !== rightKey) return leftKey.localeCompare(rightKey);
  if (leftKey && !rightKey) return -1;
  if (!leftKey && rightKey) return 1;
  return 0;
}

export function birthMonthDay(value: string | null | undefined): string | null {
  const parts = parseBirthDateParts(value);
  if (!parts.month || !parts.day) return null;
  return `${parts.month}-${parts.day}`;
}

export const BIRTH_MONTHS = MONTHS;
