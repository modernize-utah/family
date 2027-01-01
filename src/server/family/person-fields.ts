import { normalizeBirthDateValue } from "@/lib/birth-date";
import { fullNameWithSuffix } from "@/lib/person-name";
import { normalizeEmail } from "@/server/family/email";
import { ValidationError } from "@/server/tenancy/errors";

export const GENDERS = ["Male", "Female"] as const;
export type Gender = (typeof GENDERS)[number];

export function isGender(value: string): value is Gender {
  return (GENDERS as readonly string[]).includes(value);
}

export function canonicalGender(value: string | null | undefined): Gender | null {
  const next = value?.trim().toLowerCase();
  if (next === "male") {
    return "Male";
  }
  if (next === "female") {
    return "Female";
  }
  return null;
}

export function displayNameFrom(input: {
  preferredName?: string;
  givenName?: string;
  middleName?: string;
  familyName?: string;
  suffix?: string;
  name?: string | null;
}): string {
  if (input.preferredName?.trim()) {
    return input.preferredName.trim();
  }
  const combined = fullNameWithSuffix(input);
  return combined || input.name?.trim() || "";
}

function trimField(value: string | null | undefined, max: number, label: string): string | undefined {
  if (value === undefined || value === null) {
    return value === null ? "" : undefined;
  }
  const next = value.trim();
  if (next.length > max) {
    throw new ValidationError(`${label} must be ${max} characters or fewer`);
  }
  return next;
}

export function normalizeBirthDate(value: string | null | undefined): string | null | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value === null || value === "") {
    return null;
  }
  try {
    return normalizeBirthDateValue(value);
  } catch {
    throw new ValidationError("Birth date must include a year, or a month and day");
  }
}

export function normalizeGender(value: string | null | undefined): string | null | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value === null || value.trim() === "") {
    return null;
  }
  const next = canonicalGender(value);
  if (!next) {
    throw new ValidationError("Unknown gender");
  }
  return next;
}

export function normalizePhone(value: string | null | undefined): string | undefined {
  if (value === undefined || value === null) {
    return value === null ? "" : undefined;
  }
  return trimField(value, 40, "Phone");
}

export function normalizeAltEmail(value: string | null | undefined, primaryEmail?: string | null): string | undefined {
  if (value === undefined || value === null) {
    return value === null ? "" : undefined;
  }
  const altEmail = normalizeEmail(value) ?? "";
  if (altEmail && primaryEmail && altEmail === primaryEmail) {
    throw new ValidationError("Alternate email must be different from the primary email");
  }
  if (altEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(altEmail)) {
    throw new ValidationError("Alternate email is invalid");
  }
  return altEmail;
}

export type PersonDetailsInput = {
  givenName?: string;
  middleName?: string;
  familyName?: string;
  suffix?: string;
  maidenName?: string;
  preferredName?: string;
  familyTitle?: string;
  email?: string | null;
  altEmail?: string | null;
  phone?: string | null;
  birthDate?: string | null;
  sex?: string | null;
};

export function normalizePersonDetails(input: PersonDetailsInput, { requireGivenName = false } = {}) {
  const givenName = trimField(input.givenName, 80, "Given name");
  if (requireGivenName && !givenName) {
    throw new ValidationError("Given name is required");
  }
  const email = input.email === undefined ? undefined : normalizeEmail(input.email);
  return {
    givenName,
    middleName: trimField(input.middleName, 80, "Middle name"),
    familyName: trimField(input.familyName, 80, "Family name"),
    suffix: trimField(input.suffix, 80, "Suffix"),
    maidenName: trimField(input.maidenName, 80, "Maiden name"),
    preferredName: trimField(input.preferredName, 80, "Preferred name"),
    familyTitle: trimField(input.familyTitle, 80, "Family title"),
    email,
    altEmail: normalizeAltEmail(input.altEmail, email ?? null),
    phone: normalizePhone(input.phone),
    birthDate: normalizeBirthDate(input.birthDate),
    sex: normalizeGender(input.sex),
  };
}
