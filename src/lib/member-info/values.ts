import { activeFields, InfoInputError, type InfoDefinition, type InfoField } from "@/lib/member-info/dsl";

export type InfoAddress = { line1: string; line2: string; city: string; region: string; postalCode: string; country: string };
export type InfoContact = { name: string; phone: string; email: string };
export type InfoValue = string | number | boolean | string[] | InfoAddress | InfoContact;
export type InfoValues = Record<string, InfoValue>;

export const ADDRESS_PARTS = ["line1", "line2", "city", "region", "postalCode", "country"] as const;
export const CONTACT_PARTS = ["name", "phone", "email"] as const;

const TEXT_MAX = 300;
const LONG_MAX = 4000;
const VALUES_MAX_BYTES = 40_000;

function fail(field: { label: string }, message: string): never {
  throw new InfoInputError(`${field.label} ${message}`);
}

export function normalizeWebsite(value: string, label = "Website"): string {
  const text = value.trim();
  if (!text) return "";
  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    throw new InfoInputError(`${label} must be a valid website`);
  }
  if ((url.protocol !== "https:" && url.protocol !== "http:") || !url.hostname.includes(".") || url.username || url.password || candidate.length > 1000) {
    throw new InfoInputError(`${label} must be a valid website`);
  }
  return url.toString();
}

export function normalizeEmailValue(value: string, label = "Email"): string {
  const text = value.trim();
  if (text && (text.length > 254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(text))) {
    throw new InfoInputError(`${label} must be a valid email`);
  }
  return text;
}

export function normalizePhone(value: string, label = "Phone"): string {
  const text = value.trim();
  if (text && (text.length > 40 || !/^[0-9+().\-\s#*xextEXT,;]+$/.test(text) || text.replace(/\D/g, "").length < 3)) {
    throw new InfoInputError(`${label} must be a valid phone number`);
  }
  return text;
}

function isBlank(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value === "string") return value.trim() === "";
  if (Array.isArray(value)) return value.every(isBlank);
  if (typeof value === "object") return Object.values(value).every(isBlank);
  return false;
}

function text(field: InfoField, value: unknown): string {
  if (typeof value !== "string") fail(field, "must be text");
  return value.trim();
}

function checkLength(field: InfoField, value: string, cap: number): string {
  const max = Math.min(field.validation?.maxLength ?? cap, cap);
  if (value.length > max) fail(field, `must be ${max} characters or fewer`);
  if (field.validation?.minLength && value.length < field.validation.minLength) {
    fail(field, `must be at least ${field.validation.minLength} characters`);
  }
  return value;
}

function checkRange(field: InfoField, value: number): number {
  const { min, max, integer } = field.validation ?? {};
  if (!Number.isFinite(value) || Math.abs(value) > 1e15) fail(field, "must be a number");
  if (integer && !Number.isInteger(value)) fail(field, "must be a whole number");
  if (min !== undefined && value < min) fail(field, `must be at least ${min}`);
  if (max !== undefined && value > max) fail(field, `must be at most ${max}`);
  return value;
}

function toNumber(field: InfoField, value: unknown): number {
  if (typeof value === "number") return value;
  if (typeof value === "string" && /^-?\$?\s*-?[\d,]*\.?\d+$/.test(value.trim())) {
    return Number(value.replace(/[$,\s]/g, ""));
  }
  return fail(field, "must be a number");
}

/** Reads seconds, "mm:ss", or "h:mm:ss". */
export function parseDuration(value: string): number | null {
  const match = /^(?:(\d{1,4}):)?(\d{1,4}):(\d{2})$/.exec(value.trim());
  if (!match) return /^\d+$/.test(value.trim()) ? Number(value.trim()) : null;
  const [, hours, minutes, seconds] = match;
  if (Number(seconds) > 59 || (hours !== undefined && Number(minutes) > 59)) return null;
  return Number(hours ?? 0) * 3600 + Number(minutes) * 60 + Number(seconds);
}

export function formatDuration(total: number): string {
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(Math.floor(total % 60)).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}` : `${minutes}:${seconds}`;
}

function isDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function list(field: InfoField, value: unknown): string[] {
  if (!Array.isArray(value)) fail(field, "must be a list");
  const items = value.map((item) => text(field, item)).filter(Boolean);
  const max = field.validation?.maxItems ?? 50;
  if (items.length > max) fail(field, `can have at most ${max} items`);
  return items;
}

function choice(field: InfoField, value: string, previous: InfoValue | undefined): string {
  const option = field.options?.find((item) => item.value === value) ?? field.options?.find((item) => item.label.toLowerCase() === value.toLowerCase());
  if (!option) fail(field, `must be one of: ${(field.options ?? []).filter((o) => !o.deprecated).map((o) => o.value).join(", ")}`);
  const kept = previous === option.value || (Array.isArray(previous) && previous.includes(option.value));
  if (option.deprecated && !kept) fail(field, `no longer offers "${option.label}"`);
  return option.value;
}

function parts<K extends string>(field: InfoField, value: unknown, keys: readonly K[]): Record<K, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(field, "is incomplete");
  const record = value as Record<string, unknown>;
  const unknown = Object.keys(record).find((key) => !(keys as readonly string[]).includes(key));
  if (unknown) fail(field, `has an unknown part "${unknown}"`);
  return Object.fromEntries(
    keys.map((key) => {
      const part = record[key] === undefined || record[key] === null ? "" : text(field, record[key]);
      if (part.length > 200) fail(field, "is too long");
      return [key, part];
    }),
  ) as Record<K, string>;
}

export function normalizeFieldValue(field: InfoField, value: unknown, previous?: InfoValue): InfoValue | undefined {
  if (isBlank(value)) return undefined;
  switch (field.type) {
    case "text":
      return checkLength(field, text(field, value), TEXT_MAX);
    case "long_text":
      return checkLength(field, text(field, value), LONG_MAX);
    case "number":
      return checkRange(field, toNumber(field, value));
    case "currency":
      return checkRange(field, Math.round(toNumber(field, value) * 100) / 100);
    case "boolean":
      if (typeof value === "boolean") return value;
      if (value === "true" || value === "false") return value === "true";
      return fail(field, "must be yes or no");
    case "date": {
      const date = text(field, value);
      return isDate(date) ? date : fail(field, "must be a date like 2026-05-31");
    }
    case "time": {
      const time = text(field, value);
      return /^([01]\d|2[0-3]):[0-5]\d$/.test(time) ? time : fail(field, "must be a time like 14:30");
    }
    case "datetime": {
      const stamp = text(field, value).slice(0, 16);
      return /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/.test(stamp) && isDate(stamp.slice(0, 10))
        ? stamp
        : fail(field, "must be a date and time like 2026-05-31T14:30");
    }
    case "duration": {
      const seconds = typeof value === "number" ? value : typeof value === "string" ? parseDuration(value) : null;
      if (seconds === null || seconds < 0) fail(field, "must be a duration like 25:30 or 1:05:00");
      return checkRange(field, Math.round(seconds));
    }
    case "select":
      return choice(field, text(field, value), previous);
    case "multi_select":
      return [...new Set(list(field, value).map((item) => choice(field, item, previous)))];
    case "url":
      return normalizeWebsite(text(field, value), field.label);
    case "email":
      return normalizeEmailValue(text(field, value), field.label);
    case "phone":
      return normalizePhone(text(field, value), field.label);
    case "address":
      return parts(field, value, ADDRESS_PARTS);
    case "contact": {
      const contact = parts(field, value, CONTACT_PARTS);
      return { name: contact.name, phone: normalizePhone(contact.phone, field.label), email: normalizeEmailValue(contact.email, field.label) };
    }
    case "list":
      return list(field, value).map((item) => checkLength(field, item, 200));
    case "member":
    case "entry": {
      const id = text(field, value);
      return /^[A-Za-z0-9_-]{1,100}$/.test(id) ? id : fail(field, "is not valid");
    }
  }
}

export type NormalizeOptions = {
  /** Values already stored. Keys left out of `input` keep these. */
  previous?: InfoValues;
  /** Skips required checks for secure fields, which only the app can fill in. */
  deferSecure?: boolean;
  /** Keeps carried-over values that no longer pass newer validation. */
  lenient?: boolean;
};

/** Merges `input` over `previous`, validates it, and splits secure values from the rest. */
export function normalizeValues(definition: InfoDefinition, input: Record<string, unknown>, options: NormalizeOptions = {}) {
  const fields = activeFields(definition);
  const known = new Map(fields.map((field) => [field.key, field]));
  for (const key of Object.keys(input)) {
    if (!known.has(key)) {
      const retired = definition.fields.find((field) => field.key === key);
      throw new InfoInputError(retired ? `${retired.label} is no longer used in this version` : `Unknown field "${key}"`);
    }
  }
  const values: InfoValues = {};
  const secureValues: InfoValues = {};
  const missingSecure: string[] = [];
  for (const field of fields) {
    const before = options.previous && Object.hasOwn(options.previous, field.key) ? options.previous[field.key] : undefined;
    const given = Object.hasOwn(input, field.key) && input[field.key] !== undefined;
    let value: InfoValue | undefined;
    if (given) {
      value = normalizeFieldValue(field, input[field.key], before);
    } else if (before !== undefined) {
      try {
        value = normalizeFieldValue(field, before, before);
      } catch (error) {
        if (!options.lenient && !(options.deferSecure && field.secure)) throw error;
        value = before;
      }
    }
    if (value === undefined) {
      if (field.required) {
        if (field.secure && options.deferSecure) missingSecure.push(field.key);
        else if (!options.lenient) fail(field, "is required");
      }
      continue;
    }
    (field.secure ? secureValues : values)[field.key] = value;
  }
  if (JSON.stringify([values, secureValues]).length > VALUES_MAX_BYTES) throw new InfoInputError("This entry is too long");
  return { values, secureValues, missingSecure };
}

export function formatInfoValue(field: InfoField, value: InfoValue | undefined, names: Record<string, string> = {}): string {
  if (value === undefined || value === null) return "";
  const optionLabel = (item: string) => field.options?.find((option) => option.value === item)?.label ?? item;
  switch (field.type) {
    case "boolean":
      return value ? "Yes" : "No";
    case "number":
      return `${Number(value).toLocaleString("en-US")}${field.unit ? ` ${field.unit}` : ""}`;
    case "currency": {
      const code = field.unit && /^[A-Z]{3}$/.test(field.unit) ? field.unit : "USD";
      return Number(value).toLocaleString("en-US", { style: "currency", currency: code });
    }
    case "duration":
      return formatDuration(Number(value));
    case "date":
      return new Date(`${value}T00:00:00Z`).toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" });
    case "datetime":
      return new Date(`${value}:00Z`).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
    case "time":
      return new Date(`2000-01-01T${value}:00Z`).toLocaleTimeString("en-US", { timeStyle: "short", timeZone: "UTC" });
    case "select":
      return optionLabel(String(value));
    case "multi_select":
      return (value as string[]).map(optionLabel).join(", ");
    case "list":
      return (value as string[]).join(", ");
    case "address": {
      const a = value as InfoAddress;
      const cityLine = [a.city, [a.region, a.postalCode].filter(Boolean).join(" ")].filter(Boolean).join(", ");
      return [a.line1, a.line2, cityLine, a.country].filter(Boolean).join(", ");
    }
    case "contact": {
      const c = value as InfoContact;
      return [c.name, c.phone, c.email].filter(Boolean).join(" · ");
    }
    case "member":
    case "entry":
      return names[String(value)] ?? "";
    default:
      return String(value);
  }
}
