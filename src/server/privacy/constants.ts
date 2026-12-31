export const VISIBILITIES = ["public", "immediate", "extended", "private"] as const;
export type Visibility = (typeof VISIBILITIES)[number];

export const VALUE_KINDS = ["short", "long", "date", "number", "range", "ordered", "unordered"] as const;
export type ValueKind = (typeof VALUE_KINDS)[number];

export const VALUE_KIND_LABELS: Record<ValueKind, string> = {
  short: "Short text",
  long: "Long text",
  date: "Date",
  number: "Number",
  range: "Range",
  ordered: "Ordered list",
  unordered: "Unordered list",
};

export const BUILTIN_FIELD_KEYS = [
  "givenName",
  "middleName",
  "familyName",
  "suffix",
  "maidenName",
  "preferredName",
  "displayName",
  "bio",
  "birthDate",
  "sex",
  "phone",
  "altEmail",
  "email",
  "image",
  "username",
  "families",
  "relationships",
] as const;
export type BuiltinFieldKey = (typeof BUILTIN_FIELD_KEYS)[number];

export const SHORT_VALUE_MAX = 200;
export const LONG_VALUE_MAX = 4000;
export const LABEL_MAX = 80;
export const LIST_ITEM_MAX = 200;
export const LIST_MAX_ITEMS = 50;
export const NUMBER_VALUE_MAX = 40;
export const PIN_LENGTH = 6;
export const PIN_MAX_ATTEMPTS = 5;
export const PIN_LOCKOUT_MS = 15 * 60 * 1000;
export const UNLOCK_COOKIE = "family.secrets_unlock";

export function isVisibility(value: string): value is Visibility {
  return (VISIBILITIES as readonly string[]).includes(value);
}

export function isValueKind(value: string): value is ValueKind {
  return (VALUE_KINDS as readonly string[]).includes(value);
}

export function isBuiltinFieldKey(value: string): value is BuiltinFieldKey {
  return (BUILTIN_FIELD_KEYS as readonly string[]).includes(value);
}

export function defaultVisibilityFor(fieldKey: string): Visibility {
  return fieldKey === "displayName" ? "public" : "immediate";
}

export function valueLimit(kind: ValueKind): number {
  if (kind === "long" || kind === "ordered" || kind === "unordered" || kind === "range") {
    return LONG_VALUE_MAX;
  }
  if (kind === "number" || kind === "date") {
    return NUMBER_VALUE_MAX;
  }
  return SHORT_VALUE_MAX;
}

export function isListKind(kind: ValueKind): boolean {
  return kind === "ordered" || kind === "unordered";
}
