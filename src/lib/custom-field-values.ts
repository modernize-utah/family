import {
  LIST_ITEM_MAX,
  LIST_MAX_ITEMS,
  isListKind,
  valueLimit,
  type ValueKind,
} from "@/server/privacy/constants";

export type RangeValue = { min: number; max: number };

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const NUMBER_PATTERN = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/;

export function parseListValue(value: string): string[] {
  const trimmed = value.trim();
  if (!trimmed) {
    return [];
  }
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (!Array.isArray(parsed) || parsed.some((item) => typeof item !== "string")) {
      return [];
    }
    return parsed;
  } catch {
    return [];
  }
}

export function parseRangeValue(value: string): RangeValue | null {
  const draft = parseRangeDraft(value);
  if (!draft || draft.min === "" || draft.max === "") {
    return null;
  }
  const min = Number(draft.min);
  const max = Number(draft.max);
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    return null;
  }
  return { min, max };
}

export function parseRangeDraft(value: string): { min: string; max: string } | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return { min: "", max: "" };
  }
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    const min = (parsed as { min?: unknown }).min;
    const max = (parsed as { max?: unknown }).max;
    return {
      min: min === null || min === undefined || min === "" ? "" : String(min),
      max: max === null || max === undefined || max === "" ? "" : String(max),
    };
  } catch {
    return null;
  }
}

export function serializeListValue(items: string[], compact = true): string {
  const next = compact ? items.map((item) => item.trim()).filter(Boolean) : items;
  return next.length === 0 ? "" : JSON.stringify(next);
}

export function serializeRangeValue(min: string, max: string): string {
  const left = min.trim();
  const right = max.trim();
  if (!left && !right) {
    return "";
  }
  return JSON.stringify({
    min: left === "" ? null : Number(left),
    max: right === "" ? null : Number(right),
  });
}

function isRealDate(value: string): boolean {
  if (!DATE_PATTERN.test(value)) {
    return false;
  }
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function normalizeNumber(value: string, label: string): string {
  if (!NUMBER_PATTERN.test(value)) {
    throw new Error(`${label} must be a number`);
  }
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    throw new Error(`${label} must be a number`);
  }
  return value;
}

export function normalizeFieldValue(value: string, kind: ValueKind): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return "";
  }
  if (trimmed.length > valueLimit(kind) && kind !== "range" && !isListKind(kind)) {
    throw new Error(`Value must be ${valueLimit(kind)} characters or fewer`);
  }

  if (kind === "short" || kind === "long") {
    if (trimmed.length > valueLimit(kind)) {
      throw new Error(`Value must be ${valueLimit(kind)} characters or fewer`);
    }
    return trimmed;
  }

  if (kind === "date") {
    if (!isRealDate(trimmed)) {
      throw new Error("Date must be a real calendar date");
    }
    return trimmed;
  }

  if (kind === "number") {
    return normalizeNumber(trimmed, "Value");
  }

  if (kind === "range") {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new Error("Range must include a lower number and a higher number");
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Range must include a lower number and a higher number");
    }
    const minRaw = (parsed as { min?: unknown }).min;
    const maxRaw = (parsed as { max?: unknown }).max;
    if (minRaw === null || maxRaw === null || minRaw === undefined || maxRaw === undefined || minRaw === "" || maxRaw === "") {
      throw new Error("Range must include a lower number and a higher number");
    }
    if (typeof minRaw !== "number" || typeof maxRaw !== "number") {
      throw new Error("Range must include a lower number and a higher number");
    }
    const min = normalizeNumber(String(minRaw), "Range start");
    const max = normalizeNumber(String(maxRaw), "Range end");
    if (!(Number(min) < Number(max))) {
      throw new Error("Range start must be lower than range end");
    }
    const serialized = JSON.stringify({ min: Number(min), max: Number(max) });
    if (serialized.length > valueLimit(kind)) {
      throw new Error(`Value must be ${valueLimit(kind)} characters or fewer`);
    }
    return serialized;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new Error("List values must be a JSON array of text items");
  }
  if (!Array.isArray(parsed) || parsed.some((item) => typeof item !== "string")) {
    throw new Error("List values must be a JSON array of text items");
  }
  const items = parsed.map((item) => item.trim()).filter(Boolean);
  if (items.length > LIST_MAX_ITEMS) {
    throw new Error(`Lists can have at most ${LIST_MAX_ITEMS} items`);
  }
  for (const item of items) {
    if (item.length > LIST_ITEM_MAX) {
      throw new Error(`Each list item must be ${LIST_ITEM_MAX} characters or fewer`);
    }
  }
  const serialized = items.length === 0 ? "" : JSON.stringify(items);
  if (serialized.length > valueLimit(kind)) {
    throw new Error(`Value must be ${valueLimit(kind)} characters or fewer`);
  }
  return serialized;
}

export function fieldValueError(value: string, kind: ValueKind): string | null {
  try {
    normalizeFieldValue(value, kind);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : "Value is invalid";
  }
}

export function formatFieldValue(value: string | null | undefined, kind: ValueKind): string {
  if (!value) {
    return "";
  }
  if (kind === "date" && DATE_PATTERN.test(value)) {
    const [year, month, day] = value.split("-").map(Number);
    return new Date(year, month - 1, day).toLocaleDateString();
  }
  if (kind === "range") {
    const range = parseRangeValue(value);
    return range ? `${range.min} – ${range.max}` : value;
  }
  if (isListKind(kind)) {
    const items = parseListValue(value);
    if (items.length === 0) {
      return value.startsWith("[") ? "" : value;
    }
    return kind === "ordered" ? items.map((item, index) => `${index + 1}. ${item}`).join("\n") : items.join(", ");
  }
  return value;
}
