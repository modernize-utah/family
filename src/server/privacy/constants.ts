export const VISIBILITIES = ["public", "immediate", "extended", "private"] as const;
export type Visibility = (typeof VISIBILITIES)[number];

export const VALUE_KINDS = ["short", "long"] as const;
export type ValueKind = (typeof VALUE_KINDS)[number];

export const BUILTIN_FIELD_KEYS = [
  "givenName",
  "middleName",
  "familyName",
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
  return kind === "long" ? LONG_VALUE_MAX : SHORT_VALUE_MAX;
}
